import React from 'react';
import { Vote } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import {
  type VoteDisplayMode,
  getVoteProgressPercent,
} from '@/lib/voteDisplay';

export interface ContestantVoteDisplayProps {
  mode: VoteDisplayMode;
  voteCount: number;
  /** Leader vote count; used for progress bar width. Defaults to voteCount. */
  maxVotes?: number;
  isPublicVotes?: boolean;
  primaryColor?: string;
  className?: string;
  showIcon?: boolean;
  compact?: boolean;
}

export const ContestantVoteDisplay: React.FC<ContestantVoteDisplayProps> = ({
  mode,
  voteCount,
  maxVotes,
  isPublicVotes = true,
  primaryColor,
  className,
  showIcon = true,
  compact = false,
}) => {
  if (!isPublicVotes) {
    return (
      <span className={cn(compact ? 'text-xs' : 'text-sm', 'text-muted-foreground', className)}>
        Votes hidden
      </span>
    );
  }

  if (mode === 'progress_bar') {
    const percent = getVoteProgressPercent(voteCount, maxVotes ?? voteCount);
    return (
      <div className={cn('w-full', compact ? 'min-w-[72px] max-w-[120px]' : 'min-w-[80px] max-w-[140px]', className)}>
        <Progress
          value={percent}
          className={compact ? 'h-1.5' : 'h-2'}
          style={
            primaryColor
              ? ({ ['--progress-background' as string]: `${primaryColor}30` } as React.CSSProperties)
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <span className={cn('flex items-center gap-1 text-muted-foreground', compact ? 'text-xs' : 'text-sm', className)}>
      {showIcon && <Vote className={cn('shrink-0', compact ? 'h-3.5 w-3.5' : 'h-4 w-4')} />}
      <span>{voteCount.toLocaleString()} votes</span>
    </span>
  );
};

export default ContestantVoteDisplay;
