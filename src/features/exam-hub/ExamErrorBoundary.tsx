import React from 'react';

interface ExamErrorBoundaryState {
  hasError: boolean;
}

/** Contains any exam-section data/render error so the rest of the site stays up. */
export class ExamErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ExamErrorBoundaryState
> {
  state: ExamErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ExamErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Exam section error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '2rem 1rem', textAlign: 'center' }}>
          <p>পরীক্ষা অংশটি সাময়িকভাবে লোড হচ্ছে না। অনুগ্রহ করে পেজটি আবার লোড করুন।</p>
          <p>The exam section failed to load. Please reload the page.</p>
        </div>
      );
    }
    return this.props.children;
  }
}
