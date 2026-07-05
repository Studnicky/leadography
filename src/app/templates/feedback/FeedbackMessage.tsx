import { AlertCircleIcon, CheckCircle2Icon, InfoIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react';
import * as React from 'react';

import { Alert } from '../../ui/alert.js';
import { AlertDescription } from '../../ui/AlertDescription.js';
import { AlertTitle } from '../../ui/AlertTitle.js';

type FeedbackMessageTone = 'error' | 'info' | 'loading' | 'success' | 'warning';

type FeedbackMessageProps = {
  readonly 'children'?: React.ReactNode;
  readonly 'politeness'?: 'assertive' | 'polite';
  readonly 'title': React.ReactNode;
  readonly 'tone'?: FeedbackMessageTone;
};

const iconByTone = {
  'error': AlertCircleIcon,
  'info': InfoIcon,
  'loading': Loader2Icon,
  'success': CheckCircle2Icon,
  'warning': TriangleAlertIcon
};

function FeedbackMessage({
  children,
  politeness = 'polite',
  title,
  tone = 'info'
}: FeedbackMessageProps): React.JSX.Element {
  const Icon = iconByTone[tone];
  const role = politeness === 'assertive' ? 'alert' : 'status';

  return (
    <Alert role={role} variant={tone === 'error' ? 'destructive' : 'default'}>
      <Icon aria-hidden='true' className={tone === 'loading' ? 'animate-spin' : undefined} />
      <AlertTitle>{title}</AlertTitle>
      {children !== undefined && (
        <AlertDescription>
          {children}
        </AlertDescription>
      )}
    </Alert>
  );
}

export { FeedbackMessage };
