import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Bell, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  FollowEntityType,
  useFollowCount,
  useIsFollowing,
  useToggleFollow,
} from '@/hooks/useEntityFollows';
import { cn } from '@/lib/utils';

interface FollowButtonProps {
  entityType: FollowEntityType;
  entityId: string;
  size?: 'sm' | 'default' | 'lg' | 'icon';
  variant?: 'default' | 'ghost' | 'outline' | 'secondary';
  showCount?: boolean;
  className?: string;
  /** Compact icon-only style for cards */
  iconOnly?: boolean;
}

export const FollowButton: React.FC<FollowButtonProps> = ({
  entityType,
  entityId,
  size = 'sm',
  variant = 'outline',
  showCount = false,
  className,
  iconOnly = false,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: isFollowing, isLoading: checking } = useIsFollowing(entityType, entityId);
  const { data: followCount } = useFollowCount(entityType, entityId);
  const { mutate: toggleFollow, isPending } = useToggleFollow();

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      navigate('/auth');
      return;
    }

    toggleFollow({
      entityType,
      entityId,
      isFollowing: !!isFollowing,
    });
  };

  const busy = isPending || checking;
  const label = isFollowing ? 'Following' : 'Follow';

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        title={user ? label : 'Sign in to follow'}
        className={cn(
          'h-8 w-8 rounded-full bg-background/80 backdrop-blur-sm flex items-center justify-center hover:bg-background transition-colors',
          isFollowing && 'text-primary',
          className
        )}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Bell className={cn('h-4 w-4', isFollowing ? 'fill-current' : 'text-muted-foreground')} />
        )}
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant={isFollowing ? 'secondary' : variant}
      size={size}
      onClick={handleClick}
      disabled={busy}
      className={cn('gap-2', className)}
      title={user ? label : 'Sign in to follow'}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isFollowing ? (
        <Bell className="h-4 w-4 fill-current" />
      ) : (
        <Bell className="h-4 w-4" />
      )}
      <span>{label}</span>
      {showCount && typeof followCount === 'number' && followCount > 0 && (
        <span className="text-muted-foreground">({followCount})</span>
      )}
    </Button>
  );
};

export default FollowButton;
