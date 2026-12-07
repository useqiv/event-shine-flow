import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type VoteOptionRow = {
  clientId: string;
  id?: string;
  vote_quantity: number;
  price: number;
};

interface SortableVoteOptionRowProps {
  option: VoteOptionRow;
  index: number;
  canRemove: boolean;
  quantityLabel?: string;
  priceLabel?: string;
  onChange: (index: number, field: 'vote_quantity' | 'price', value: string) => void;
  onRemove: (index: number) => void;
}

export const SortableVoteOptionRow: React.FC<SortableVoteOptionRowProps> = ({
  option,
  index,
  canRemove,
  quantityLabel = 'Number of Votes',
  priceLabel = 'Bundle price (total)',
  onChange,
  onRemove,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: option.clientId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`grid grid-cols-1 md:grid-cols-[auto_1fr_1fr_auto] gap-3 items-end ${
        isDragging ? 'ring-2 ring-primary rounded-md' : ''
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing touch-none p-2 mb-0.5 hover:bg-muted rounded"
        aria-label="Drag to reorder voting option"
      >
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </button>
      <div className="space-y-1">
        <Label>{quantityLabel}</Label>
        <Input
          type="number"
          min="1"
          step="1"
          value={option.vote_quantity}
          onChange={(e) => onChange(index, 'vote_quantity', e.target.value)}
          required
        />
      </div>
      <div className="space-y-1">
        <Label>{priceLabel}</Label>
        <Input
          type="number"
          min="0.01"
          step="0.01"
          value={option.price}
          onChange={(e) => onChange(index, 'price', e.target.value)}
          required
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={() => onRemove(index)}
        disabled={!canRemove}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
};

export const createVoteOptionClientId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `vote-option-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
