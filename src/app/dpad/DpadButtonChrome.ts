import type React from 'react';

export class DpadButtonChrome {
  static readonly className = 'h-auto w-auto p-0 has-[>svg]:px-0 hover:bg-transparent';

  static readonly style: React.CSSProperties = {
    'alignItems': 'center',
    'background': 'color-mix(in srgb, var(--background) 85%, transparent)',
    'border': '1px solid var(--border)',
    'borderRadius': '4px',
    'color': 'var(--foreground)',
    'cursor': 'pointer',
    'display': 'flex',
    'fontSize': '14px',
    'height': '32px',
    'justifyContent': 'center',
    'lineHeight': 1,
    'width': '32px'
  };
}
