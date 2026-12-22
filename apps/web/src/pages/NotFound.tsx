// [wp5] 404 page for unknown routes, in the seasonal theme.
import { Link, useLocation } from "react-router-dom";
import { THEMES } from "../themes";
import { ThemeProvider } from "../themes/ThemeProvider";
import { surfaceFor } from "../components/themeSurface";
import { seasonalThemeId } from "../lib/seasonalTheme";

export default function NotFound() {
  const { pathname } = useLocation();
  const theme = THEMES[seasonalThemeId()];
  const surface = surfaceFor(theme);
  return (
    <ThemeProvider theme={theme} target="document">
      <main
        className="min-h-screen flex items-center justify-center p-6"
        style={surface.page}
        data-testid="not-found"
      >
        <div className="max-w-sm w-full rounded-3xl p-8 text-center shadow-xl" style={surface.panel}>
          <div className="text-5xl mb-4" aria-hidden="true">
            {theme.emoji}
          </div>
          <h1 className="font-theme-display text-3xl mb-2" style={{ color: surface.heading }}>
            Page not found
          </h1>
          <p className="mb-6 break-words" style={{ color: surface.muted }}>
            There&apos;s nothing at <code className="text-sm">{pathname}</code>. If someone sent
            you a card, check the link.
          </p>
          <div className="flex flex-col gap-3">
            <Link to="/" className="rounded-full px-6 py-3 font-bold" style={surface.primary}>
              Go to the home page
            </Link>
            <Link
              to={`/create?theme=${theme.id}`}
              className="rounded-full px-6 py-3 font-bold"
              style={surface.secondary}
            >
              {theme.copy.cta}
            </Link>
          </div>
        </div>
      </main>
    </ThemeProvider>
  );
}
