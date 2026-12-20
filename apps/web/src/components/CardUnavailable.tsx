import { useNavigate } from "react-router-dom";

type CardUnavailableProps = {
  /** notFound: unknown/expired/deleted card. error: network/server problem. */
  variant: "notFound" | "error";
  onRetry?: () => void;
};

/** Friendly screen for a card that can't be shown. */
export default function CardUnavailable({
  variant,
  onRetry,
}: CardUnavailableProps) {
  const navigate = useNavigate();
  const btn =
    "px-6 py-3 bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold rounded-full shadow-lg hover:shadow-xl transition-all hover:scale-105";

  return (
    <div className="relative z-10 max-w-sm mx-6 rounded-3xl bg-white/80 border border-white shadow-xl p-8 text-center animate-fadeIn">
      {variant === "notFound" ? (
        <>
          <div className="text-5xl mb-4">💌</div>
          <h2 className="text-2xl font-bold text-pink-600 mb-2">
            This card isn&apos;t available
          </h2>
          <p className="text-slate-600 mb-6">
            The link may be wrong, or the card has expired or been removed by
            its creator.
          </p>
          <button onClick={() => navigate("/create")} className={btn}>
            Create your own card 💌
          </button>
        </>
      ) : (
        <>
          <div className="text-5xl mb-4">📡</div>
          <h2 className="text-2xl font-bold text-pink-600 mb-2">
            Couldn&apos;t load the card
          </h2>
          <p className="text-slate-600 mb-6">
            Please check your connection and try again.
          </p>
          {onRetry && (
            <button onClick={onRetry} className={btn}>
              Try again
            </button>
          )}
        </>
      )}
    </div>
  );
}
