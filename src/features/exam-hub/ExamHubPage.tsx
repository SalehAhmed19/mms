import React, { Suspense } from 'react';
import { ExamErrorBoundary } from './ExamErrorBoundary';

// Lazy wrapper: the 1680-question bank loads only on /exam,
// never in the homepage bundle.
const ExamHubPageInner = React.lazy(() =>
  import('./ExamHubPageInner').then((m) => ({ default: m.ExamHubPageInner })),
);

export function ExamHubPage() {
  return (
    <ExamErrorBoundary>
      <Suspense
        fallback={
          <div style={{ padding: '3rem 1rem', textAlign: 'center' }}>
            পরীক্ষা হাব লোড হচ্ছে… / Loading exam hub…
          </div>
        }
      >
        <ExamHubPageInner />
      </Suspense>
    </ExamErrorBoundary>
  );
}
