import { Suspense, lazy } from "react";
import { Navigate, Routes, Route, useParams } from "react-router-dom";
import Home from "./pages/Home";
// [wp5] heavy routes are code-split (React.lazy + Suspense)
// import CreatePage from "./pages/create/CreatePage";
// import CardPage from "./pages/CardPage";
import ReceiverPage from "./pages/ReceiverPage";
// import UnlockAnimationDemo from "./pages/create/UnlockAnimationDemo";
import ErrorTest from "./pages/ErrorTest";
import NotFound from "./pages/NotFound";

const CreatePage = lazy(() => import("./pages/create/CreatePage"));
const CardPage = lazy(() => import("./pages/CardPage"));
const UnlockAnimationDemo = lazy(() => import("./pages/create/UnlockAnimationDemo"));

function RouteFallback() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="min-h-screen flex items-center justify-center bg-theme-bg"
    >
      <span className="h-10 w-10 rounded-full border-4 border-current border-t-transparent animate-spin motion-reduce:animate-none text-theme-primary" />
    </div>
  );
}

/**
 * [wp5] /s/:slug is normally served by the API (link-preview HTML that
 * redirects to /r/:slug). If it ever reaches the SPA, redirect here.
 */
function ShareRedirect() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={slug ? `/r/${encodeURIComponent(slug)}` : "/"} replace />;
}

export default function App() {
  return (
    <div>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/create" element={<CreatePage />} />
          <Route path="/unlock-demo" element={<UnlockAnimationDemo />} />
          <Route path="/c/:slug" element={<CardPage />} />
          <Route path="/r/:slug" element={<ReceiverPage />} />
          <Route path="/v/:slug" element={<ReceiverPage />} />
          <Route path="/s/:slug" element={<ShareRedirect />} />
          <Route path="/s" element={<Navigate to="/" replace />} />
          {/* Test route for ErrorBoundary - remove in production */}
          {import.meta.env.DEV && (
            <Route path="/error-test" element={<ErrorTest />} />
          )}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </div>
  );
}
