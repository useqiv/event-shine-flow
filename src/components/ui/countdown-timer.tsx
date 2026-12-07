import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CountdownTimerProps {
  endDate: string;
  startDate?: string;
  className?: string;
  align?: 'start' | 'end';
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const calculateTimeLeft = (
  endDate: string,
  startDate?: string
): { timeLeft: TimeLeft | null; status: 'upcoming' | 'active' | 'ended' } => {
  const now = new Date().getTime();
  const end = new Date(endDate).getTime();
  const start = startDate ? new Date(startDate).getTime() : now;

  if (now < start) {
    const difference = start - now;
    return {
      status: 'upcoming',
      timeLeft: {
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((difference % (1000 * 60)) / 1000),
      },
    };
  }

  if (now > end) {
    return { status: 'ended', timeLeft: null };
  }

  const difference = end - now;
  return {
    status: 'active',
    timeLeft: {
      days: Math.floor(difference / (1000 * 60 * 60 * 24)),
      hours: Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
      minutes: Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60)),
      seconds: Math.floor((difference % (1000 * 60)) / 1000),
    },
  };
};

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  endDate,
  startDate,
  className = '',
  align = 'start',
}) => {
  const initial = calculateTimeLeft(endDate, startDate);
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(initial.timeLeft);
  const [status, setStatus] = useState<'upcoming' | 'active' | 'ended'>(initial.status);
  const isEndAligned = align === 'end';

  useEffect(() => {
    const tick = () => {
      const next = calculateTimeLeft(endDate, startDate);
      setStatus(next.status);
      setTimeLeft(next.timeLeft);
    };

    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  }, [endDate, startDate]);

  if (status === 'ended') {
    return (
      <div
        className={cn(
          'flex min-w-0 items-center gap-2 text-destructive',
          isEndAligned && 'justify-end text-right',
          className,
        )}
      >
        <Clock className="h-4 w-4 shrink-0" />
        <span className="font-medium">Voting has ended</span>
      </div>
    );
  }

  if (!timeLeft) return null;

  const targetDate = status === 'upcoming' && startDate ? startDate : endDate;
  const statusLabel = status === 'upcoming' ? 'Starts in' : 'Ends in';
  const targetLabel = status === 'upcoming' ? 'Starts' : 'Ends';

  const TimeBlock = ({ value, label }: { value: number; label: string }) => (
    <div className="flex min-w-0 flex-col items-center">
      <div className="min-w-[2rem] rounded-md bg-primary/10 px-1 py-1 text-center text-xs font-bold text-primary sm:min-w-[2.75rem] sm:rounded-lg sm:px-2.5 sm:text-base md:min-w-[3rem] md:px-3 md:text-xl">
        {value.toString().padStart(2, '0')}
      </div>
      <span className="mt-1 text-[9px] text-muted-foreground sm:text-[10px] md:text-xs">{label}</span>
    </div>
  );

  return (
    <div className={cn('min-w-0', isEndAligned && 'text-right', className)}>
      <div
        className={cn(
          'mb-1.5 flex min-w-0 items-center gap-1',
          isEndAligned && 'justify-end',
        )}
      >
        <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground sm:h-4 sm:w-4" />
        <span className="truncate text-xs text-muted-foreground">{statusLabel}</span>
      </div>
      <div
        className={cn(
          'flex flex-wrap items-center gap-0.5 sm:gap-1.5 md:gap-2',
          isEndAligned && 'justify-end',
        )}
      >
        <TimeBlock value={timeLeft.days} label="Days" />
        <span className="text-sm font-bold text-muted-foreground sm:text-lg">:</span>
        <TimeBlock value={timeLeft.hours} label="Hrs" />
        <span className="text-sm font-bold text-muted-foreground sm:text-lg">:</span>
        <TimeBlock value={timeLeft.minutes} label="Min" />
        <span className="text-sm font-bold text-muted-foreground sm:text-lg">:</span>
        <TimeBlock value={timeLeft.seconds} label="Sec" />
      </div>
      <p className="mt-1.5 break-words text-[11px] leading-snug text-muted-foreground sm:text-xs">
        {targetLabel} {format(new Date(targetDate), 'MMM d, yyyy • h:mm a')}
      </p>
    </div>
  );
};
