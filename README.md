# 💝 Valentine Card

A modern, interactive digital Valentine's Day card creator with customizable photos, stickers, text layers, and engaging unlock animations.

## ✨ Features

### Card Creation

- **Multiple Templates**: Choose from 8+ beautiful card templates with different layouts
- **Photo Upload & Editing**: Add up to 5 photos with advanced editing capabilities
  - Multiple shape options (circle, heart, star, hexagon, etc.)
  - Position, scale, and rotate controls
  - Object-fit options (cover/contain)
- **Stickers & Decorations**: Add romantic stickers and decorative elements
- **Text Layers**: Add customizable text with various fonts, colors, and styles
- **Background Customization**: Choose from pre-designed backgrounds

### Interactive Unlock Animations

Choose from 4 different unlock mechanisms for your card recipient:

- **Bring Together**: Drag two avatars together to unlock
- **Break Heart**: Drag a key to the heart lock
- **Scratch Card**: Scratch to reveal the card
- **Find The Real Heart**: Find the correct heart among decoys

### Sharing

- Unique shareable links for each card
- Edit token for card creators to modify their cards
- Mobile-responsive viewer experience

## 🛠 Tech Stack

### Frontend (Web App)

- **React 18** with TypeScript
- **Vite** for fast development and building
- **Tailwind CSS** for styling
- **React Router** for navigation
- **Gesture handling** with pointer events for smooth mobile interactions

### Backend (API)

- **Node.js** with TypeScript
- **Express** framework
- **Prisma ORM** for database management
- **MYSQL** database

### DevOps

- **Docker** & **Docker Compose** for containerization
- **npm** for package management

## 📁 Project Structure

```
valentine-card/
├── apps/
│   ├── api/              # Backend API server
│   │   ├── src/
│   │   │   └── index.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   └── package.json
│   │
│   └── web/              # Frontend React application
│       ├── src/
│       │   ├── pages/
│       │   │   ├── create/        # Card creation page
│       │   │   ├── reveal/        # Unlock animations
│       │   │   ├── CardPage.tsx   # Card viewer
│       │   │   ├── ExportPage.tsx # Share/export
│       │   │   └── Home.tsx       # Landing page
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── public/
│       │   ├── avatars/
│       │   ├── background/
│       │   ├── stickers/
│       │   └── templates/
│       └── package.json
│
├── docker-compose.yml
└── package.json
```

## 🚀 Getting Started

### Prerequisites

- **Node.js** 22+
- **npm**
- **Docker** & **Docker Compose** (for the database and photo storage)

### Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/Kaungkhantk3/Valentine_Card.git
   cd valentine-card
   ```

2. **Create the settings files**

   ```bash
   cp .env.example .env
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env
   ```

   Use the same database password and storage keys in `.env` and `apps/api/.env`.

3. **Start the database and photo storage**

   ```bash
   docker compose up -d
   ```

4. **Set up and start the API**

   ```bash
   cd apps/api
   npm install
   npm run db:migrate
   npm run storage:setup
   npm run dev
   ```

5. **Start the web app**, in another terminal

   ```bash
   cd apps/web
   npm install
   npm run dev
   ```

6. **Open your browser**
   - Frontend: `http://localhost:5173`
   - API: `http://localhost:4000`

## 💻 Development

### Frontend Development

The web app runs on Vite with hot module replacement for fast development.

```bash
cd apps/web
npm run dev
```

### Backend Development

The API server uses tsx for auto-restart on file changes.

```bash
cd apps/api
npm run dev
```

### Database Management

**Generate Prisma Client:**

```bash
cd apps/api
npx prisma generate
```

**Create a new migration:**

```bash
cd apps/api
npx prisma migrate dev --name your_migration_name
```

**Open Prisma Studio (Database GUI):**

```bash
cd apps/api
npx prisma studio
```

## 🔒 Security Configuration

The API reads these settings from `apps/api/.env` (see `apps/api/.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEB_ORIGIN` | dev: `http://localhost:5173`, `http://localhost:4173` (+127.0.0.1) | Comma-separated CORS allowlist of exact origins. **Required in production.** |
| `TRUST_PROXY` | `false` | Express `trust proxy`. Set to `1` behind a single reverse proxy/load balancer so rate limits see the real client IP. |
| `MINIO_PUBLIC_BASE_URL` | – | Public base URL of the bucket. Card photo URLs must live under `<MINIO_PUBLIC_BASE_URL>/<MINIO_BUCKET>/photos/`. |

| `PUBLIC_WEB_URL` | first `WEB_ORIGIN` | Public URL of the web app. Link previews (`GET /s/:slug`) redirect to `${PUBLIC_WEB_URL}/r/<slug>` and use the static image `${PUBLIC_WEB_URL}/og/<themeId>.png` (1200×630). |
| `REPORT_BLOCK_THRESHOLD` | `5` | Abuse reports after which a card is automatically `BLOCKED`. Reports are de-duplicated per IP + card (best-effort, in memory). |
| `CARD_TTL_DAYS` | `90` | New cards expire after this many days (`0` = never). A **product decision** the owner can change; it only affects cards created afterwards. |

Rate limits (per IP, per 15 minutes): 100 requests overall, 30 uploads (photos, backgrounds and share images share this budget), 10 card creations, 10 abuse reports.

### Uploads & privacy

- `POST /upload` (photos, ≤10MB) and `POST /upload-background` (custom template backgrounds, ≤3MB, JPEG/PNG/WebP only) detect the type from the file's magic bytes, never from the client.
- JPEG uploads are stored **without** Exif/XMP (APP1) and IPTC (APP13) metadata, so GPS position and camera details are not published. Only the Exif orientation is kept so phone photos are not shown sideways. PNG/WebP metadata is not stripped.
- `moderateImage()` in `apps/api/src/index.ts` is a no-op hook where an image-moderation API can be plugged in.

### Link previews

Share `https://<api-host>/s/<slug>` on social media: it returns a tiny HTML page with Open Graph / Twitter tags (theme-specific title, description and static image; never the message or photos) and immediately redirects to the web app. It is sent with `X-Robots-Tag: noindex` and a strict per-route Content-Security-Policy (only its own hashed redirect script may run); all other helmet defaults are unchanged.

### Object storage: public read + CORS

`npm run storage:setup` creates the bucket and allows anonymous **read** only for the prefixes the app writes (`photos/`, `backgrounds/`, `cards/`). Listing and writing stay private.

Cards are rendered and exported in the browser with `<canvas>`. If the bucket is on a different origin from the web app, its images must be served with CORS headers, otherwise the canvas becomes "tainted" and export/download fails. The storage in `docker-compose.yml` already sends them, and the production setup serves everything from one origin.

On S3 or other S3-compatible storage with per-bucket CORS, use a bucket CORS configuration such as:

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": ["https://cards.example.com", "http://localhost:5173"],
      "AllowedMethods": ["GET", "HEAD"],
      "AllowedHeaders": ["*"],
      "MaxAgeSeconds": 3600
    }
  ]
}
```

(e.g. `aws s3api put-bucket-cors --bucket vday --cors-configuration file://cors.json`). Uploads always go through the API, so the bucket never needs `PUT` from browsers.

## 📦 Building for Production

To run everything on one server with Docker and HTTPS, follow [DEPLOY.md](DEPLOY.md).

To build and run the parts yourself:

```bash
cd apps/web
npm ci
VITE_API_URL=https://api.example.com npm run build   # static files in dist/

cd ../api
npm ci
npm run build
npm run db:migrate
node dist/setupStorage.js
NODE_ENV=production npm start
```

The API's settings are listed in `apps/api/.env.example`. The web host must serve `index.html` for unknown paths, because the app does its own routing.

## 🎨 Customization

### Adding New Templates

1. Add template images to `apps/web/public/templates/`
2. Update template definitions in `apps/web/src/pages/create/templates.ts`

### Adding New Stickers

1. Add sticker images to `apps/web/public/stickers/`
2. Update sticker definitions in `apps/web/src/pages/create/stickers.ts`

### Adding New Shapes

Update shape definitions in `apps/web/src/pages/create/shapes.ts`

## 📱 Mobile Support

The application is fully responsive and optimized for mobile devices with:

- Touch-friendly gesture controls
- Responsive layouts
- Mobile-optimized unlock animations
- Smooth scrolling and interactions

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

## 👨‍💻 Author

**Kaung Khant Kyaw** - [@Kaungkhantk3](https://github.com/Kaungkhantk3)

## 🙏 Acknowledgments

- Icons from [Lucide React](https://lucide.dev/)
- UI components built with [Tailwind CSS](https://tailwindcss.com/)
- Database management with [Prisma](https://www.prisma.io/)

---

Made with ❤️ for Valentine's Day