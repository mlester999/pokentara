import { gameBrand, gameConfig } from '@pokentara/config';

export default function AdminPage() {
  return (
    <main className="pk-panel admin-card">
      <img className="admin-card__mark" src={gameBrand.logo.faviconPath} alt="" aria-hidden />
      <h1>{gameBrand.name} Administration</h1>
      <p>
        The administration portal is not implemented yet. Player management, moderation, economy
        review and audit tooling arrive in a later approved phase. This shell exists only to prove
        the application starts and deploys correctly.
      </p>
      <div className="admin-card__status">
        <span className="pk-chip">
          <span className="pk-chip__dot" aria-hidden />
          Phase {gameConfig.build.phase} · {gameConfig.build.label} · no admin features yet
        </span>
      </div>
    </main>
  );
}
