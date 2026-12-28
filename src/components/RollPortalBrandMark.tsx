import React from 'react';

interface RollPortalBrandMarkProps {
  /**
   * 'horizontal' — Official logo with "RollPortal" wordmark (use wherever site name appears)
   * 'symbol'     — Isolated portal emblem without text (use in compact headers, collapsed sidebar, icons)
   */
  variant: 'horizontal' | 'symbol';
  className?: string;
  alt?: string;
  priority?: boolean;
  onLoad?: () => void;
  onError?: () => void;
  imgRef?: React.Ref<HTMLImageElement>;
}

export const ROLLPORTAL_HORIZONTAL_WEBP = '/assets/brand/rollportal-logo-horizontal.webp';
export const ROLLPORTAL_HORIZONTAL_PNG = '/assets/brand/rollportal-logo-horizontal.png';
export const ROLLPORTAL_SYMBOL_WEBP = '/assets/brand/rollportal-symbol-192.webp';
export const ROLLPORTAL_SYMBOL_PNG = '/assets/brand/rollportal-symbol-192.png';

/**
 * Renders the official RollPortal brand mark preserving exact original aspect ratio
 * and transparency, with zero distortion, recoloring, or artificial filters.
 */
export const RollPortalBrandMark: React.FC<RollPortalBrandMarkProps> = ({
  variant,
  className = '',
  alt = 'RollPortal',
  priority = false,
  onLoad,
  onError,
  imgRef,
}) => {
  const isHorizontal = variant === 'horizontal';
  const webpSrc = isHorizontal ? ROLLPORTAL_HORIZONTAL_WEBP : ROLLPORTAL_SYMBOL_WEBP;
  const pngSrc = isHorizontal ? ROLLPORTAL_HORIZONTAL_PNG : ROLLPORTAL_SYMBOL_PNG;

  const hasFullWidth = /\bw-full\b/.test(className);
  const hasFullHeight = /\bh-full\b/.test(className);
  const pictureSizeClasses = `${hasFullWidth ? 'w-full ' : ''}${hasFullHeight ? 'h-full ' : ''}`;

  return (
    <picture
      className={`inline-flex items-center justify-center shrink-0 max-w-full max-h-full select-none ${pictureSizeClasses}`}
    >
      <source srcSet={webpSrc} type="image/webp" />
      <img
        ref={imgRef}
        src={pngSrc}
        alt={alt}
        width={isHorizontal ? 216 : 36}
        height={isHorizontal ? 72 : 36}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        draggable={false}
        onLoad={onLoad}
        onError={onError}
        className={`block object-contain max-w-full max-h-full select-none ${className}`}
      />
    </picture>
  );
};
