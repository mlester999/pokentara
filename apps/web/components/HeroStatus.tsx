'use client';

/**
 * Status row under the hero actions.
 *
 * While public player statistics are disabled (all of Phase 1 — there is no
 * multiplayer and no authenticated accounts yet) this renders only a compact
 * honest stage badge. When a real validated endpoint is enabled later, the
 * row shows Players Online / Players Today; any fetch failure, malformed
 * payload or stale timestamp falls back to the badge. No fabricated values,
 * ever.
 */
import { useEffect, useState } from 'react';
import { gameConfig } from '@pokentara/config';
import type { PlayerStats } from '../lib/player-stats';
import { fetchPlayerStats } from '../lib/player-stats';

export function HeroStatus({ enabled, url }: { enabled: boolean; url: string | undefined }) {
  const [stats, setStats] = useState<PlayerStats | null>(null);

  useEffect(() => {
    if (!enabled || !url) return;
    let alive = true;
    void fetchPlayerStats(url).then((result) => {
      if (alive) setStats(result);
    });
    return () => {
      alive = false;
    };
  }, [enabled, url]);

  if (enabled && url && stats) {
    return (
      <dl className="hero-stats" data-testid="player-stats">
        <div className="hero-stats__item">
          <dt>Players Online</dt>
          <dd>{stats.onlinePlayers.toLocaleString('en-US')}</dd>
        </div>
        <div className="hero-stats__item">
          <dt>Players Today</dt>
          <dd>{stats.dailyActivePlayers.toLocaleString('en-US')}</dd>
        </div>
      </dl>
    );
  }

  return (
    <span className="pk-chip pk-chip--positive hero-status" data-testid="hero-stage">
      <span className="pk-chip__dot" aria-hidden />
      {gameConfig.build.stage} · Phase {gameConfig.build.phase} {gameConfig.build.label}
    </span>
  );
}
