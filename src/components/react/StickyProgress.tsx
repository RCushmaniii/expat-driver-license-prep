interface Props {
  current: number;
  total: number;
  correctCount: number;
  passingScore: number;
  /** Test-day mode: never reveal how many are correct before the end. */
  hideScore?: boolean;
  /** Remaining time, preformatted (m:ss), for timed sessions. */
  clock?: string | null;
  lowTime?: boolean;
  /** 1-based question the learner is looking at (defaults to answered + 1). */
  position?: number;
}

export default function StickyProgress({
  current,
  total,
  correctCount,
  passingScore,
  hideScore = false,
  clock = null,
  lowTime = false,
  position,
}: Props) {
  const progress = Math.round((current / total) * 100);
  const answered = current;
  const remaining = total - current;
  const canStillPass = correctCount + remaining >= passingScore;
  const currentlyPassing = correctCount >= passingScore;

  let statusColor = "bg-navy";
  let statusText = `${correctCount}/${total} correct`;
  if (hideScore) {
    statusText = `${answered} of ${total} answered`;
  } else if (answered > 0) {
    if (currentlyPassing) {
      statusColor = "bg-success";
      statusText = `${correctCount}/${answered} correct — Passing`;
    } else if (!canStillPass) {
      statusColor = "bg-error";
      statusText = `${correctCount}/${answered} correct — Cannot pass`;
    } else {
      statusColor = "bg-warning";
      statusText = `${correctCount}/${answered} correct — Need ${passingScore - correctCount} more`;
    }
  }

  return (
    <div className="sticky bottom-0 md:top-16 z-40 bg-surface-white/95 backdrop-blur border-t md:border-b md:border-t-0 border-border px-4 py-3">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-text-secondary">
            Question {position ?? Math.min(current + 1, total)} of {total}
          </span>
          <span className="flex items-center gap-3">
            <span className="text-text-secondary font-medium">{statusText}</span>
            {clock && (
              <span
                className={`font-mono font-semibold tabular-nums ${lowTime ? "text-error" : "text-navy"}`}
                aria-label={`Time left ${clock}`}
              >
                {clock}
              </span>
            )}
          </span>
        </div>
        <div className="progress-bar">
          <div
            className={`progress-bar-fill ${statusColor}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
