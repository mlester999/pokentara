/**
 * Primary hero actions. Destinations come from centralized configuration —
 * never hardcoded. In Phase 2 the Play Now destination can become an
 * auth-aware route by changing only the configured URL / this component's
 * href resolution; the visual design stays untouched.
 */
export function HeroActions({
  playUrl,
  spectateUrl,
}: {
  playUrl: string | undefined;
  spectateUrl: string | undefined;
}) {
  return (
    <div className="hero-actions">
      {playUrl ? (
        <a
          className="pk-button pk-button--primary hero-actions__play"
          href={playUrl}
          data-testid="play-now"
        >
          Play Now
        </a>
      ) : (
        <span className="pk-chip" data-testid="play-unavailable">
          <span className="pk-chip__dot" aria-hidden />
          Public playtest not open yet
        </span>
      )}
      {spectateUrl ? (
        <a
          className="pk-button pk-button--ghost hero-actions__spectate"
          href={spectateUrl}
          data-testid="spectate"
        >
          Spectate
        </a>
      ) : null}
    </div>
  );
}
