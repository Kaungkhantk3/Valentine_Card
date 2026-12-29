# Deploying on one server

`docker-compose.prod.yml` runs the web app, API, MySQL and photo storage on a
single Linux server, behind [Caddy](https://caddyserver.com/), which gets and
renews the HTTPS certificate. Everything is served from one domain, so there is
no CORS to configure.

| Path | Goes to |
| --- | --- |
| `/cards`, `/upload*`, `/s/*`, `/health` | API |
| `/vday/photos/*`, `/vday/backgrounds/*`, `/vday/cards/*` | Uploaded images, read-only |
| everything else | Web app |

Only ports 80 and 443 are published. MySQL and storage are not reachable from outside.

## What you need

- A Linux server with Docker and the Compose plugin. Images are built on the
  server; 2 GB of RAM is a sensible minimum.
- A domain whose DNS `A` record points at the server.
- Ports 80 and 443 open (443 on UDP too, for HTTP/3).

## First deploy

```bash
git clone https://github.com/Kaungkhantk3/Valentine_Card.git
cd Valentine_Card
cp .env.production.example .env.production
nano .env.production        # fill it in, see below
chmod 600 .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Check it with `curl https://your-domain/health`, which should print `{"ok":true}`.

## Settings

All in `.env.production`:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SITE_URL` | yes | Public address, such as `https://cards.example.com`. No trailing slash. |
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | yes | Database passwords. Use `openssl rand -hex 24`. |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | yes | Photo storage credentials. Same command. |
| `REPORT_BLOCK_THRESHOLD` | no | Reports before a card is blocked. Default 5. |
| `CARD_TTL_DAYS` | no | Days until a new card expires. Default 90, `0` = never. |

The compose file derives the API's other settings from these.

- MySQL reads its passwords only when its volume is first created. Changing them
  in the file later does not change the database.
- `SITE_URL` is built into the web app and saved in each card's photo links.
  Choose the domain before people make cards: cards made before a change keep
  pointing at the old one.

## Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

This updates the API and the web app together, API first. Keep it that way: the
API rejects templates it does not know, so a newer web app needs the newer API.

Database migrations run before the new API starts. If one fails, the API does
not start: see `docker compose -f docker-compose.prod.yml --env-file .env.production logs setup`.
Back up first.

## Backups

Cards are in MySQL and photos are in the storage volume, so back up both and
copy the files off the server. Storage stops for a few seconds.

```bash
alias dc='docker compose -f docker-compose.prod.yml --env-file .env.production'

dc exec -T mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction vday' > cards.sql
dc stop storage
docker run --rm -v valentine-card_storage_data:/data:ro -v "$PWD":/backup busybox tar czf /backup/photos.tgz -C /data .
dc start storage
```

To restore, which **replaces the current cards and photos**:

```bash
dc exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" vday' < cards.sql
dc stop storage
docker run --rm -v valentine-card_storage_data:/data -v "$PWD":/backup busybox sh -c 'rm -rf /data/* && tar xzf /backup/photos.tgz -C /data'
dc start storage
```

## Why not the MinIO image?

`minio/minio` can no longer be pulled from Docker Hub and the project is
archived. Both compose files use [SeaweedFS](https://github.com/seaweedfs/seaweedfs),
which speaks the same S3 protocol. The API still uses the MinIO client library
and `MINIO_*` setting names, and works with any S3-compatible storage.
