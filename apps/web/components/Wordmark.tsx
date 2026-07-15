import { gameBrand } from '@pokentara/config';

/**
 * Temporary text wordmark built from the centralized brand configuration.
 * A production logo can replace this component (and /favicon.svg) without
 * touching any page — every usage renders through here.
 */
export function Wordmark({ size = 'nav' }: { size?: 'nav' | 'hero' }) {
  return (
    <span className={`wordmark wordmark--${size}`}>
      {size === 'nav' ? (
        <img
          className="wordmark__mark"
          src={gameBrand.logo.faviconPath}
          alt=""
          aria-hidden
          width={28}
          height={28}
        />
      ) : null}
      <span className="wordmark__name">{gameBrand.name}</span>
    </span>
  );
}
