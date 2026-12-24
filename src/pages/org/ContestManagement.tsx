import React, { useState, useEffect, useMemo } from 'react';
import { getContestDisplayVotes } from '@/lib/contestVotes';
import { useParams, Link } from 'react-router-dom';
import OrganizationLayout from '@/components/layout/OrganizationLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { ImageUpload } from '@/components/ui/image-upload';
import { CSVImport, ContestantCSVRow } from '@/components/ui/csv-import';
import { ShareButtons } from '@/components/ui/share-buttons';
import { SortableContestantCard } from '@/components/org/SortableContestantCard';
import {
  SortableVoteOptionRow,
  createVoteOptionClientId,
  type VoteOptionRow,
} from '@/components/org/SortableVoteOptionRow';
import { FraudAlertsCard } from '@/components/org/FraudAlertsCard';
import EntityTransactionHistory from '@/components/org/EntityTransactionHistory';
import { ShareCardGenerator } from '@/components/org/ShareCardGenerator';
import { ContestQRDialog } from '@/components/org/ContestQRDialog';
import { ContestEmbedGenerator } from '@/components/org/ContestEmbedGenerator';
import { ContestBrandingForm } from '@/components/org/ContestBrandingForm';
import { BrandingPreview } from '@/components/org/BrandingPreview';
import { CategoryManager } from '@/components/org/CategoryManager';
import { useContestCategories } from '@/hooks/useContestCategories';
import { LiveStreamEmbed } from '@/components/live/LiveStreamEmbed';

import { useContest, useContestants } from '@/hooks/useContests';
import { useContestRevenueByCurrency } from '@/hooks/useContestRevenueByCurrency';
import { useUpdateContest, useCreateContestant, useUpdateContestant, useDeleteContestant, useBulkDeleteContestants, useReorderContestants, useOrganizationStats } from '@/hooks/useOrganization';
import MultiCurrencyRevenueSummary from '@/components/org/MultiCurrencyRevenueSummary';
import {
  applyCommissionToRevenueByCurrency,
  getActiveRevenueCurrencies,
  hasMultipleRevenueCurrencies,
} from '@/lib/revenueByCurrency';
import { useRealtimeContestants, useRealtimeContest } from '@/hooks/useRealtimeContestants';
import CurrencySelector, { formatCurrency, getCurrencySymbol } from '@/components/ui/currency-selector';
import EventPayoutRequest from '@/components/org/EventPayoutRequest';
import { supabase } from '@/integrations/supabase/client';
import { fetchPlatformCommissionSettings } from '@/lib/platformCommission';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { 
  DndContext, 
  closestCenter, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors,
  DragEndEvent 
} from '@dnd-kit/core';
import { 
  arrayMove, 
  SortableContext, 
  sortableKeyboardCoordinates, 
  verticalListSortingStrategy 
} from '@dnd-kit/sortable';
import { Trophy, Users, Vote, PlusCircle, BarChart3, Download, ArrowLeft, Edit, Copy, Link as LinkIcon, Save, FileSpreadsheet, Share2, Pencil, Camera, Trash2, Search, ArrowUpDown, ChevronLeft, ChevronRight, Filter, TrendingUp, Award, PieChart, Info, DollarSign, Megaphone, Video, Radio, QrCode } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, Cell } from 'recharts';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ContestantVoteDisplay } from '@/components/contest/ContestantVoteDisplay';
import { normalizeVoteDisplayMode, type VoteDisplayMode } from '@/lib/voteDisplay';
import { exportToCsv, formatDateForExport } from '@/lib/exportCsv';
import { getContestShareUrl, getContestantShareUrl } from '@/lib/urlHelpers';

const categories = [
  'Music', 'Beauty', 'Fashion', 'Sports', 'Talent',
  'Dance', 'Photography', 'Art', 'Tech', 'Other'
];


const ContestManagement = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: contest, isLoading } = useContest(id || '');
  const { data: contestants, isLoading: contestantsLoading } = useContestants(id || '');
  const { data: contestCategories } = useContestCategories(id || '');
  const { data: orgStats } = useOrganizationStats();
  const updateContest = useUpdateContest();
  const createContestant = useCreateContestant();
  const updateContestant = useUpdateContestant();
  const deleteContestant = useDeleteContestant();
  const bulkDeleteContestants = useBulkDeleteContestants();
  const reorderContestants = useReorderContestants();

  // Enable real-time updates
  useRealtimeContestants(id || '');
  useRealtimeContest(id || '');

  // Fetch commission rates
  const { data: orgApproval } = useQuery({
    queryKey: ['org-approval-commission-contest', user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from('organization_approvals')
        .select('vote_commission_rate, special_commission_rate')
        .eq('organization_id', user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const { data: platformSettings } = useQuery({
    queryKey: ['platform-commission-settings-contest'],
    queryFn: fetchPlatformCommissionSettings,
  });

  const platformVoteCommission = platformSettings?.vote_commission_percentage || platformSettings?.platform_commission_percentage || 10;
  const voteCommission = orgApproval?.vote_commission_rate ?? orgApproval?.special_commission_rate ?? platformVoteCommission;

  const {
    grossByCurrency: contestGrossByCurrency,
    totalVotes: revenueTotalVotes,
  } = useContestRevenueByCurrency(id);
  const netByCurrency = applyCommissionToRevenueByCurrency(contestGrossByCurrency, voteCommission);
  const contestCurrency = contest?.vote_currency || 'NGN';
  const primaryCurrency = getActiveRevenueCurrencies(contestGrossByCurrency, contestCurrency)[0];
  const totalRevenue = contestGrossByCurrency[primaryCurrency] || 0;
  const netRevenue = netByCurrency[primaryCurrency] || 0;
  const multiCurrencyRevenue = hasMultipleRevenueCurrencies(contestGrossByCurrency);
  const requestableByCurrency = orgStats?.requestableBalanceByCurrency?.[primaryCurrency] || 0;
  const withdrawableBalance = Math.max(0, Math.min(netRevenue, requestableByCurrency));

  const [isAddContestantOpen, setIsAddContestantOpen] = useState(false);
  const [isEditContestantOpen, setIsEditContestantOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [contestantToDelete, setContestantToDelete] = useState<any>(null);
  const [editingContestant, setEditingContestant] = useState<any>(null);
  const [isCSVImportOpen, setIsCSVImportOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [selectedContestants, setSelectedContestants] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'votes-high' | 'votes-low' | 'name'>('order');
  const [minVotes, setMinVotes] = useState('');
  const [maxVotes, setMaxVotes] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [newContestant, setNewContestant] = useState({
    name: '',
    bio: '',
    photo_url: '',
    performance: '',
    category_id: '',
  });

  // Filter and sort contestants
  const filteredContestants = useMemo(() => {
    if (!contestants) return [];
    
    let filtered = [...contestants];
    
    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      filtered = filtered.filter((c: any) => 
        c.name.toLowerCase().includes(query) ||
        (c.bio && c.bio.toLowerCase().includes(query))
      );
    }

    // Apply vote range filter
    const minV = minVotes ? parseInt(minVotes, 10) : null;
    const maxV = maxVotes ? parseInt(maxVotes, 10) : null;
    if (minV !== null && !isNaN(minV)) {
      filtered = filtered.filter((c: any) => c.vote_count >= minV);
    }
    if (maxV !== null && !isNaN(maxV)) {
      filtered = filtered.filter((c: any) => c.vote_count <= maxV);
    }
    
    // Apply sorting
    switch (sortBy) {
      case 'votes-high':
        filtered.sort((a: any, b: any) => b.vote_count - a.vote_count);
        break;
      case 'votes-low':
        filtered.sort((a: any, b: any) => a.vote_count - b.vote_count);
        break;
      case 'name':
        filtered.sort((a: any, b: any) => a.name.localeCompare(b.name));
        break;
      case 'order':
      default:
        filtered.sort((a: any, b: any) => (a.display_order || 0) - (b.display_order || 0));
        break;
    }
    
    return filtered;
  }, [contestants, searchQuery, sortBy, minVotes, maxVotes]);

  const leaderboardMaxVotes = useMemo(() => {
    if (!contestants?.length) return 1;
    return Math.max(...contestants.map((c: any) => Number(c.vote_count) || 0), 1);
  }, [contestants]);

  // Statistics for filtered contestants
  const filteredStats = useMemo(() => {
    if (filteredContestants.length === 0) {
      return { totalVotes: 0, averageVotes: 0, topPerformer: null };
    }
    const totalVotes = filteredContestants.reduce((sum: number, c: any) => sum + c.vote_count, 0);
    const averageVotes = totalVotes / filteredContestants.length;
    const topPerformer = filteredContestants.reduce((top: any, c: any) => 
      !top || c.vote_count > top.vote_count ? c : top, null);
    return { totalVotes, averageVotes, topPerformer };
  }, [filteredContestants]);

  // Chart data for vote distribution (top 10 contestants)
  const chartData = useMemo(() => {
    if (filteredContestants.length === 0) return [];
    const sorted = [...filteredContestants].sort((a: any, b: any) => b.vote_count - a.vote_count);
    return sorted.slice(0, 10).map((c: any) => ({
      name: c.name.length > 12 ? c.name.slice(0, 12) + '...' : c.name,
      fullName: c.name,
      votes: c.vote_count,
    }));
  }, [filteredContestants]);

  // Pagination
  const totalPages = Math.ceil(filteredContestants.length / pageSize);
  const paginatedContestants = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredContestants.slice(start, start + pageSize);
  }, [filteredContestants, currentPage, pageSize]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sortBy, minVotes, maxVotes, pageSize]);

  // For drag-and-drop, use the paginated list
  const sortedContestants = useMemo(() => {
    return paginatedContestants;
  }, [paginatedContestants]);

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Edit contest form state
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    category: '',
    image_url: '',
    mobile_image_url: '',
    start_date: '',
    end_date: '',
    vote_price: 100,
    vote_currency: 'NGN',
    custom_slug: '',
    brand_primary_color: '#7c3aed',
    brand_secondary_color: '#f97316',
    brand_logo_url: '',
    is_live_voting: false,
    live_voting_show_votes: false,
    vote_display_mode: 'count' as VoteDisplayMode,
    stream_url: '',
    stream_platform: 'youtube' as 'youtube' | 'twitch' | 'custom',
    is_free_voting: false,
  });
  const [voteOptions, setVoteOptions] = useState<VoteOptionRow[]>([]);

  const { data: contestVoteOptions = [] } = useQuery({
    queryKey: ['contest-vote-options', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contest_vote_options')
        .select('id, vote_quantity, price, sort_order')
        .eq('contest_id', id!)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!id,
  });

  // Share card state
  const [shareCardContestant, setShareCardContestant] = useState<any>(null);
  const [contestQrOpen, setContestQrOpen] = useState(false);

  // Initialize edit form when contest data loads
  useEffect(() => {
    if (contest) {
      setEditForm({
        title: contest.title || '',
        description: contest.description || '',
        category: contest.category || '',
        image_url: contest.image_url || '',
        mobile_image_url: contest.mobile_image_url || '',
        start_date: contest.start_date ? new Date(contest.start_date).toISOString().slice(0, 16) : '',
        end_date: contest.end_date ? new Date(contest.end_date).toISOString().slice(0, 16) : '',
        vote_price: Number(contest.vote_price) || 100,
        vote_currency: contest.vote_currency || 'NGN',
        custom_slug: (contest as any).custom_slug || '',
        brand_primary_color: (contest as any).brand_primary_color || '#7c3aed',
        brand_secondary_color: (contest as any).brand_secondary_color || '#f97316',
        brand_logo_url: (contest as any).brand_logo_url || '',
        is_live_voting: (contest as any).is_live_voting || false,
        live_voting_show_votes: Boolean((contest as any).live_voting_show_votes),
        vote_display_mode: normalizeVoteDisplayMode((contest as any).vote_display_mode),
        stream_url: (contest as any).stream_url || '',
        stream_platform: (contest as any).stream_platform || 'youtube',
        is_free_voting: Boolean((contest as any).is_free_voting),
      });
    }
  }, [contest]);

  useEffect(() => {
    if (contestVoteOptions.length > 0) {
      setVoteOptions(
        contestVoteOptions.map((option: any) => ({
          clientId: option.id || createVoteOptionClientId(),
          id: option.id,
          vote_quantity: Number(option.vote_quantity) || 1,
          price: Number(option.price) || 1,
        }))
      );
      return;
    }

    if (contest) {
      const voteQuantity = Math.max(1, Number((contest as any).vote_amount || 1));
      const unitPrice = Number(contest.vote_price) || 1;
      setVoteOptions([
        {
          clientId: createVoteOptionClientId(),
          vote_quantity: voteQuantity,
          price: unitPrice * voteQuantity,
        },
      ]);
    }
  }, [contestVoteOptions, contest]);

  const handleAddContestant = async () => {
    if (!id || !newContestant.name) return;
    
    // For category-based contests, require a category
    const isCategoryBased = (contest as any)?.contest_type === 'category';
    if (isCategoryBased && !newContestant.category_id) {
      toast.error('Please select a category for this contestant');
      return;
    }
    
    try {
      await createContestant.mutateAsync({
        contest_id: id,
        name: newContestant.name,
        bio: newContestant.bio,
        photo_url: newContestant.photo_url,
        performance: newContestant.performance,
        category_id: isCategoryBased ? newContestant.category_id : null,
      });
      setIsAddContestantOpen(false);
      setNewContestant({ name: '', bio: '', photo_url: '', performance: '', category_id: '' });
    } catch (error) {
      console.error('Failed to add contestant:', error);
    }
  };

  const handleEditContestant = (contestant: any) => {
    setEditingContestant({
      id: contestant.id,
      name: contestant.name,
      bio: contestant.bio || '',
      photo_url: contestant.photo_url || '',
      performance: contestant.performance || '',
      category_id: contestant.category_id || '',
    });
    setIsEditContestantOpen(true);
  };

  const handleSaveContestant = async () => {
    if (!editingContestant) return;
    
    // For category-based contests, require a category
    const isCategoryBased = (contest as any)?.contest_type === 'category';
    if (isCategoryBased && !editingContestant.category_id) {
      toast.error('Please select a category for this contestant');
      return;
    }
    
    try {
      await updateContestant.mutateAsync({
        id: editingContestant.id,
        name: editingContestant.name,
        bio: editingContestant.bio,
        photo_url: editingContestant.photo_url,
        performance: editingContestant.performance,
        category_id: isCategoryBased ? editingContestant.category_id : null,
      });
      setIsEditContestantOpen(false);
      setEditingContestant(null);
    } catch (error) {
      console.error('Failed to update contestant:', error);
    }
  };

  const handleDeleteContestant = async () => {
    if (!contestantToDelete) return;
    try {
      await deleteContestant.mutateAsync(contestantToDelete.id);
      setIsDeleteDialogOpen(false);
      setContestantToDelete(null);
      setSelectedContestants(prev => {
        const next = new Set(prev);
        next.delete(contestantToDelete.id);
        return next;
      });
    } catch (error) {
      console.error('Failed to delete contestant:', error);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedContestants.size === 0) return;
    try {
      await bulkDeleteContestants.mutateAsync(Array.from(selectedContestants));
      setIsBulkDeleteDialogOpen(false);
      setSelectedContestants(new Set());
    } catch (error) {
      console.error('Failed to bulk delete contestants:', error);
    }
  };

  const handleSelectContestant = (id: string, selected: boolean) => {
    setSelectedContestants(prev => {
      const next = new Set(prev);
      if (selected) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked && sortedContestants) {
      setSelectedContestants(new Set(sortedContestants.map((c: any) => c.id)));
    } else {
      setSelectedContestants(new Set());
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (!over || active.id === over.id) return;

    const oldIndex = sortedContestants.findIndex((c: any) => c.id === active.id);
    const newIndex = sortedContestants.findIndex((c: any) => c.id === over.id);
    
    if (oldIndex === -1 || newIndex === -1) return;

    const newOrder = arrayMove(sortedContestants, oldIndex, newIndex);
    const updates = newOrder.map((contestant: any, index: number) => ({
      id: contestant.id,
      display_order: index + 1,
    }));

    await reorderContestants.mutateAsync(updates);
  };

  const handleCSVImport = async (data: ContestantCSVRow[]) => {
    if (!id) return;
    setIsImporting(true);
    try {
      for (const contestant of data) {
        await createContestant.mutateAsync({
          contest_id: id,
          name: contestant.name,
          bio: contestant.bio || '',
          performance: contestant.performance || '',
          photo_url: '',
        });
      }
      toast.success(`Successfully imported ${data.length} contestant(s)`);
    } catch (error: any) {
      toast.error(`Import failed: ${error.message}`);
      throw error;
    } finally {
      setIsImporting(false);
    }
  };

  const handleCopyLink = () => {
    const url = getContestShareUrl((contest as any)?.custom_slug || id!, true);
    navigator.clipboard.writeText(url);
    toast.success('Contest link copied to clipboard!');
  };

  const handleCopyContestantLink = (contestantId: string, contestantName: string) => {
    const url = getContestantShareUrl((contest as any)?.custom_slug || id!, contestantId, true);
    navigator.clipboard.writeText(url);
    toast.success(`Link for ${contestantName} copied!`);
  };

  const handleToggleActive = async () => {
    if (!contest) return;
    await updateContest.mutateAsync({
      id: contest.id,
      is_active: !contest.is_active,
    });
  };

  const handleSaveContestDetails = async () => {
    if (!contest) {
      toast.error('Contest data not loaded. Please refresh the page.');
      return;
    }
    
    if (!editForm.title.trim()) {
      toast.error('Contest title is required');
      return;
    }
    
    const sanitizedVoteOptions = editForm.is_free_voting
      ? []
      : voteOptions
          .map((option) => ({
            id: option.id,
            vote_quantity: Math.max(1, Math.floor(Number(option.vote_quantity) || 0)),
            price: Number(option.price) || 0,
          }))
          .filter((option) => option.price > 0);

    if (!editForm.is_free_voting && sanitizedVoteOptions.length === 0) {
      toast.error('Add at least one valid voting option');
      return;
    }

    const votePrice = editForm.is_free_voting ? 0 : (Number(editForm.vote_price) || 0);
    if (!editForm.is_free_voting && votePrice <= 0) {
      toast.error('Vote price must be greater than zero');
      return;
    }

    try {
      await updateContest.mutateAsync({
        id: contest.id,
        title: editForm.title.trim(),
        description: editForm.description?.trim() || null,
        category: editForm.category,
        image_url: editForm.image_url || null,
        mobile_image_url: editForm.mobile_image_url || null,
        start_date: editForm.start_date ? new Date(editForm.start_date).toISOString() : contest.start_date,
        end_date: editForm.end_date ? new Date(editForm.end_date).toISOString() : contest.end_date,
        vote_price: votePrice,
        vote_amount: editForm.is_free_voting
          ? 1
          : Math.min(...sanitizedVoteOptions.map((option) => option.vote_quantity)),
        vote_currency: editForm.vote_currency || 'NGN',
        custom_slug: editForm.custom_slug?.trim() || null,
        brand_primary_color: editForm.brand_primary_color || '#7c3aed',
        brand_secondary_color: editForm.brand_secondary_color || '#f97316',
        brand_logo_url: editForm.brand_logo_url || null,
        is_live_voting: editForm.is_live_voting,
        live_voting_show_votes: editForm.live_voting_show_votes,
        vote_display_mode: editForm.vote_display_mode,
        stream_url: editForm.stream_url || null,
        stream_platform: editForm.stream_platform || 'youtube',
        is_free_voting: editForm.is_free_voting,
      });

      const { error: deleteOptionsError } = await supabase
        .from('contest_vote_options')
        .delete()
        .eq('contest_id', contest.id);

      if (deleteOptionsError) throw deleteOptionsError;

      if (!editForm.is_free_voting && sanitizedVoteOptions.length > 0) {
        const { error: insertOptionsError } = await supabase
          .from('contest_vote_options')
          .insert(
            sanitizedVoteOptions.map((option, index) => ({
              contest_id: contest.id,
              vote_quantity: option.vote_quantity,
              price: option.price,
              sort_order: index,
              is_active: true,
            }))
          );

        if (insertOptionsError) throw insertOptionsError;
      }
    } catch (error: any) {
      console.error('Failed to update contest:', error);
      toast.error(error?.message || 'Failed to update contest');
    }
  };

  const handleVoteOptionChange = (index: number, field: 'vote_quantity' | 'price', value: string) => {
    setVoteOptions((prev) =>
      prev.map((option, idx) =>
        idx === index
          ? {
              ...option,
              [field]: field === 'vote_quantity' ? Math.max(1, Math.floor(Number(value) || 0)) : Number(value),
            }
          : option
      )
    );
  };

  const addVoteOption = () => {
    setVoteOptions((prev) => [
      ...prev,
      { clientId: createVoteOptionClientId(), vote_quantity: 1, price: 1 },
    ]);
  };

  const removeVoteOption = (index: number) => {
    setVoteOptions((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleVoteOptionDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setVoteOptions((prev) => {
      const oldIndex = prev.findIndex((option) => option.clientId === active.id);
      const newIndex = prev.findIndex((option) => option.clientId === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  const handleExportContestants = () => {
    if (!filteredContestants || filteredContestants.length === 0) {
      toast.error('No contestants to export');
      return;
    }

    const headers = [
      { key: 'rank', label: 'Rank' },
      { key: 'name', label: 'Name' },
      { key: 'bio', label: 'Bio' },
      { key: 'performance', label: 'Performance' },
      { key: 'vote_count', label: 'Votes' },
      { key: 'created_at', label: 'Added Date' },
    ];

    const exportData = filteredContestants.map((c: any, index: number) => ({
      rank: index + 1,
      name: c.name,
      bio: c.bio || '',
      performance: c.performance || '',
      vote_count: c.vote_count,
      created_at: formatDateForExport(c.created_at),
    }));

    const filterSuffix = searchQuery || minVotes || maxVotes ? '-filtered' : '';
    exportToCsv(exportData, `${contest?.title || 'contest'}-results${filterSuffix}-${format(new Date(), 'yyyy-MM-dd')}`, headers);
    toast.success(`Exported ${filteredContestants.length} contestants successfully`);
  };

  const handleExportLeaderboard = () => {
    if (!contestants || contestants.length === 0) {
      toast.error('No data to export');
      return;
    }

    const headers = [
      { key: 'rank', label: 'Rank' },
      { key: 'name', label: 'Contestant Name' },
      { key: 'vote_count', label: 'Total Votes' },
      { key: 'percentage', label: 'Vote Percentage' },
    ];

    const totalVotes = contestants.reduce((sum: number, c: any) => sum + c.vote_count, 0);
    
    const exportData = contestants.map((c: any, index: number) => ({
      rank: index + 1,
      name: c.name,
      vote_count: c.vote_count,
      percentage: totalVotes > 0 ? `${((c.vote_count / totalVotes) * 100).toFixed(2)}%` : '0%',
    }));

    exportToCsv(exportData, `${contest?.title || 'contest'}-leaderboard-${format(new Date(), 'yyyy-MM-dd')}`, headers);
    toast.success('Leaderboard exported successfully');
  };

  if (isLoading) {
    return (
      <OrganizationLayout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64" />
        </div>
      </OrganizationLayout>
    );
  }

  if (!contest) {
    return (
      <OrganizationLayout>
        <div className="text-center py-16">
          <p className="text-muted-foreground">Contest not found</p>
          <Link to="/org/contests">
            <Button variant="link">Back to Contests</Button>
          </Link>
        </div>
      </OrganizationLayout>
    );
  }

  return (
    <OrganizationLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Link to="/org/contests">
              <Button variant="ghost" size="icon" className="shrink-0">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">{contest.title}</h1>
              <p className="text-sm text-muted-foreground">
                {format(new Date(contest.start_date), 'MMM d')} - {format(new Date(contest.end_date), 'MMM d, yyyy')}
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="border-red-500/40 text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                // Open as a presentation popup (no opener chain for security),
                // then the live page prompts fullscreen so the address bar is hidden.
                const liveUrl = `${window.location.origin}/org/contests/${id}/live?present=1`;
                window.open(
                  liveUrl,
                  `live-voting-${id}`,
                  'popup=yes,width=1400,height=900,menubar=no,toolbar=no,location=no,status=no,scrollbars=yes',
                );
              }}
            >
              <Radio className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Live Voting (Real-time)</span>
              <span className="sm:hidden">Live</span>
            </Button>
            <Link to={`/org/contests/${id}/analytics`}>
              <Button variant="outline" size="sm">
                <BarChart3 className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Analytics</span>
              </Button>
            </Link>
            <Link to={`/org/contests/${id}/marketing`}>
              <Button variant="outline" size="sm">
                <Megaphone className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Marketing</span>
              </Button>
            </Link>
            <ShareButtons
              title={contest.title}
              description={contest.description || `Vote now in ${contest.title}`}
              url={getContestShareUrl((contest as any)?.custom_slug || id!, true)}
            />
            <Button variant="outline" size="sm" onClick={handleCopyLink}>
              <Copy className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Copy Link</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setContestQrOpen(true)} aria-label="Contest QR code">
              <QrCode className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">QR Code</span>
            </Button>
            <Button
              size="sm"
              variant={contest.is_active ? "destructive" : "default"}
              onClick={handleToggleActive}
            >
              {contest.is_active ? 'Deactivate' : 'Activate'}
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total Votes</p>
                  <p className="text-2xl font-bold">
                    {getContestDisplayVotes(revenueTotalVotes || 0, contest as any).toLocaleString()}
                  </p>
                </div>
                <Vote className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
          {(contest as any)?.contest_type !== 'category' && (
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Contestants</p>
                  <p className="text-2xl font-bold">{contestants?.length || 0}</p>
                </div>
                <Users className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
          )}
          {!((contest as any)?.is_free_voting) && (
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Vote Price</p>
                  <p className="text-lg sm:text-2xl font-bold tabular-nums break-words">
                    {formatCurrency(Number(contest.vote_price), contest.vote_currency || 'NGN')}
                  </p>
                </div>
                <Trophy className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
          )}
          <Card className="col-span-2 sm:col-span-1 lg:col-span-2">
            <CardContent className="pt-6">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <MultiCurrencyRevenueSummary
                    grossByCurrency={contestGrossByCurrency}
                    commissionRatePercent={voteCommission}
                    listingCurrency={contestCurrency}
                    size="sm"
                  />
                </div>
                <DollarSign className="h-8 w-8 text-muted-foreground shrink-0" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-green-200 dark:border-green-800 col-span-2 sm:col-span-3 lg:col-span-1">
            <CardContent className="pt-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1">
                    <p className="text-sm text-muted-foreground">
                      {multiCurrencyRevenue ? `Withdraw (${primaryCurrency})` : 'Net Revenue'}
                    </p>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <Info className="h-3 w-3 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p className="text-xs">
                            {voteCommission}% commission deducted per currency.
                            {multiCurrencyRevenue ? ' Use Wallet for other currencies.' : ''}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  {!multiCurrencyRevenue && (
                    <p className="text-xl sm:text-2xl font-bold text-green-600 dark:text-green-400 tabular-nums break-words">
                      {formatCurrency(netRevenue, primaryCurrency)}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-muted-foreground tabular-nums break-words">
                    Available: {formatCurrency(withdrawableBalance, primaryCurrency)}
                  </p>
                  <EventPayoutRequest
                    mode="dialog"
                    netRevenue={withdrawableBalance}
                    currency={primaryCurrency}
                    itemType="contest"
                    itemTitle={contest.title}
                    triggerVariant="outline"
                    triggerSize="sm"
                    triggerClassName="w-full mt-2"
                  />
                </div>
                <TrendingUp className="h-8 w-8 shrink-0 text-green-600 dark:text-green-400 hidden sm:block" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="contestants" className="space-y-4">
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <TabsList className="w-max sm:w-auto">
              <TabsTrigger value="contestants">Contestants</TabsTrigger>
              {(contest as any)?.contest_type === 'category' && (
                <TabsTrigger value="categories">Categories</TabsTrigger>
              )}
              <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
              <TabsTrigger value="transactions">Transactions</TabsTrigger>
              <TabsTrigger value="payout">Payout</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="contestants" className="space-y-4">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-semibold">Contestants ({contestants?.length || 0})</h2>
                  {sortedContestants.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={selectedContestants.size === sortedContestants.length && sortedContestants.length > 0}
                        onCheckedChange={handleSelectAll}
                      />
                      <span className="text-sm text-muted-foreground">Select all</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-2 flex-wrap">
                  {selectedContestants.size > 0 && (
                    <Button 
                      variant="destructive" 
                      size="sm"
                      onClick={() => setIsBulkDeleteDialogOpen(true)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete ({selectedContestants.size})
                    </Button>
                  )}
                  {(contest as any)?.contest_type !== 'category' ? (
                    <>
                      <Button variant="outline" onClick={() => setIsCSVImportOpen(true)}>
                        <FileSpreadsheet className="mr-2 h-4 w-4" />
                        Import CSV
                      </Button>
                      <Dialog open={isAddContestantOpen} onOpenChange={setIsAddContestantOpen}>
                        <DialogTrigger asChild>
                          <Button>
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Add Contestant
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Add New Contestant</DialogTitle>
                          </DialogHeader>
                          <div className="space-y-4">
                            <div className="space-y-2">
                              <Label>Name *</Label>
                              <Input
                                placeholder="Contestant name"
                                value={newContestant.name}
                                onChange={(e) => setNewContestant(prev => ({ ...prev, name: e.target.value }))}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Bio</Label>
                              <Textarea
                                placeholder="Short bio..."
                                value={newContestant.bio}
                                onChange={(e) => setNewContestant(prev => ({ ...prev, bio: e.target.value }))}
                              />
                            </div>
                            <ImageUpload
                              bucket="contestant-images"
                              value={newContestant.photo_url}
                              onChange={(url) => setNewContestant(prev => ({ ...prev, photo_url: url }))}
                              label="Photo"
                            />
                            <div className="space-y-2">
                              <Label>Performance/Entry</Label>
                              <Input
                                placeholder="e.g., Song title, routine name"
                                value={newContestant.performance}
                                onChange={(e) => setNewContestant(prev => ({ ...prev, performance: e.target.value }))}
                              />
                            </div>
                            <Button onClick={handleAddContestant} className="w-full" disabled={createContestant.isPending}>
                              {createContestant.isPending ? 'Adding...' : 'Add Contestant'}
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground flex items-center">
                      Add contestants from the Categories tab
                    </p>
                  )}
                </div>
              </div>

              {/* Search and Filter */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search contestants..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                      <ArrowUpDown className="h-4 w-4 mr-2" />
                      <SelectValue placeholder="Sort by" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="order">Custom Order</SelectItem>
                      <SelectItem value="votes-high">Votes: High to Low</SelectItem>
                      <SelectItem value="votes-low">Votes: Low to High</SelectItem>
                      <SelectItem value="name">Name: A to Z</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                  <Input
                    type="number"
                    placeholder="Min"
                    value={minVotes}
                    onChange={(e) => setMinVotes(e.target.value)}
                    className="w-20"
                    min="0"
                  />
                  <span className="text-muted-foreground">-</span>
                  <Input
                    type="number"
                    placeholder="Max"
                    value={maxVotes}
                    onChange={(e) => setMaxVotes(e.target.value)}
                    className="w-20"
                    min="0"
                  />
                  <Select value={pageSize.toString()} onValueChange={(v) => setPageSize(parseInt(v))}>
                    <SelectTrigger className="w-[90px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="6">6 / page</SelectItem>
                      <SelectItem value="12">12 / page</SelectItem>
                      <SelectItem value="24">24 / page</SelectItem>
                      <SelectItem value="48">48 / page</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              {(searchQuery || minVotes || maxVotes) && (
                <p className="text-sm text-muted-foreground">
                  Showing {sortedContestants.length} of {filteredContestants.length} filtered ({contestants?.length || 0} total)
                </p>
              )}

              {/* Filtered Statistics Summary */}
              {filteredContestants.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="bg-muted/50">
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <TrendingUp className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Average Votes</p>
                          <p className="text-xl font-bold">{filteredStats.averageVotes.toFixed(1)}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="bg-muted/50">
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <Award className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Top Performer</p>
                          <p className="text-xl font-bold truncate max-w-[150px]" title={filteredStats.topPerformer?.name}>
                            {filteredStats.topPerformer?.name || 'N/A'}
                          </p>
                          {filteredStats.topPerformer && (
                            <p className="text-xs text-muted-foreground">{filteredStats.topPerformer.vote_count.toLocaleString()} votes</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Vote Distribution Chart */}
              {chartData.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <PieChart className="h-4 w-4" />
                      Vote Distribution (Top 10)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 20 }}>
                          <XAxis type="number" tickFormatter={(v) => v.toLocaleString()} />
                          <YAxis 
                            type="category" 
                            dataKey="name" 
                            width={100} 
                            tick={{ fontSize: 12 }}
                          />
                          <RechartsTooltip 
                            formatter={(value: number) => [value.toLocaleString(), 'Votes']}
                            labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
                            contentStyle={{ 
                              backgroundColor: 'hsl(var(--popover))', 
                              border: '1px solid hsl(var(--border))',
                              borderRadius: '8px'
                            }}
                          />
                          <Bar dataKey="votes" radius={[0, 4, 4, 0]}>
                            {chartData.map((entry, index) => (
                              <Cell 
                                key={`cell-${index}`} 
                                fill={index === 0 ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground) / 0.5)'} 
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Fraud Detection Alerts */}
              <FraudAlertsCard contestId={id || ''} />
            </div>

            <CSVImport
              open={isCSVImportOpen}
              onOpenChange={setIsCSVImportOpen}
              onImport={handleCSVImport}
              isImporting={isImporting}
            />

            {contestantsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-48" />
                ))}
              </div>
            ) : sortedContestants.length > 0 ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={sortedContestants.map((c: any) => c.id)} strategy={verticalListSortingStrategy}>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {sortedContestants.map((contestant: any) => (
                      <SortableContestantCard
                        key={contestant.id}
                        contestant={contestant}
                        isSelected={selectedContestants.has(contestant.id)}
                        contestId={id || ''}
                        contestTitle={contest?.title || ''}
                        brandPrimaryColor={editForm.brand_primary_color}
                        voteDisplayMode={normalizeVoteDisplayMode((contest as any)?.vote_display_mode)}
                        maxVotes={leaderboardMaxVotes}
                        onSelect={handleSelectContestant}
                        onEdit={handleEditContestant}
                        onDelete={(c) => {
                          setContestantToDelete(c);
                          setIsDeleteDialogOpen(true);
                        }}
                        onCopyLink={handleCopyContestantLink}
                        onShareCard={setShareCardContestant}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            ) : filteredContestants.length === 0 && (searchQuery || minVotes || maxVotes) ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <Search className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">No contestants match your filters.</p>
                  <Button 
                    variant="link" 
                    onClick={() => { setSearchQuery(''); setMinVotes(''); setMaxVotes(''); }}
                  >
                    Clear filters
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="py-8 text-center">
                  <Users className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">No contestants yet. Add your first contestant to get started.</p>
                </CardContent>
              </Card>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4">
                <p className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(1)}
                    disabled={currentPage === 1}
                  >
                    First
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let pageNum;
                      if (totalPages <= 5) {
                        pageNum = i + 1;
                      } else if (currentPage <= 3) {
                        pageNum = i + 1;
                      } else if (currentPage >= totalPages - 2) {
                        pageNum = totalPages - 4 + i;
                      } else {
                        pageNum = currentPage - 2 + i;
                      }
                      return (
                        <Button
                          key={pageNum}
                          variant={currentPage === pageNum ? "default" : "outline"}
                          size="sm"
                          onClick={() => setCurrentPage(pageNum)}
                          className="w-8"
                        >
                          {pageNum}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={currentPage === totalPages}
                  >
                    Last
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {(contest as any)?.contest_type === 'category' && (
            <TabsContent value="categories" className="space-y-4">
              <CategoryManager contestId={id || ''} />
            </TabsContent>
          )}

          <TabsContent value="leaderboard">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {editForm.brand_logo_url && (
                      <img 
                        src={editForm.brand_logo_url} 
                        alt="Contest Logo" 
                        className="h-8 object-contain"
                      />
                    )}
                    <CardTitle>Leaderboard</CardTitle>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleExportLeaderboard}>
                    <Download className="mr-2 h-4 w-4" />
                    Export CSV
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {contestants && contestants.length > 0 ? (
                  <div className="space-y-2">
                    {(() => {
                      const sorted = [...contestants].sort((a: any, b: any) => b.vote_count - a.vote_count);
                      const maxVotes = sorted[0]?.vote_count || 1;
                      return sorted.map((contestant: any, index: number) => (
                      <div 
                        key={contestant.id} 
                        className="flex items-center gap-4 p-3 rounded-lg bg-secondary/30 transition-all"
                        style={index === 0 ? { 
                          borderLeft: `4px solid ${editForm.brand_primary_color}`,
                          backgroundColor: `${editForm.brand_primary_color}10`
                        } : undefined}
                      >
                        <span 
                          className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-white"
                          style={{ 
                            backgroundColor: index === 0 ? editForm.brand_primary_color :
                                            index === 1 ? editForm.brand_secondary_color :
                                            index === 2 ? `${editForm.brand_primary_color}80` :
                                            'hsl(var(--muted-foreground))'
                          }}
                        >
                          {index + 1}
                        </span>
                        <div className="h-10 w-10 rounded-full bg-secondary overflow-hidden flex-shrink-0">
                          {contestant.photo_url ? (
                            <img src={contestant.photo_url} alt={contestant.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <Users className="h-5 w-5 text-muted-foreground" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1">
                          <p className="font-medium">{contestant.name}</p>
                        </div>
                        <ContestantVoteDisplay
                          mode={editForm.vote_display_mode}
                          voteCount={contestant.vote_count}
                          maxVotes={maxVotes}
                          primaryColor={editForm.brand_primary_color}
                        />
                      </div>
                    ));
                    })()}
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-8">No contestants to display</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="transactions">
            <EntityTransactionHistory
              entityType="contest"
              entityId={id || ''}
              currency={contest.vote_currency || 'NGN'}
            />
          </TabsContent>

          <TabsContent value="payout" className="space-y-6">
            <EventPayoutRequest
              netRevenue={withdrawableBalance}
              currency={contestCurrency}
              itemType="contest"
              itemTitle={contest.title}
            />
          </TabsContent>

          <TabsContent value="settings" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Contest Details</CardTitle>
                <CardDescription>Update your contest information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-title">Contest Title *</Label>
                  <Input
                    id="edit-title"
                    value={editForm.title}
                    onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-description">Description</Label>
                  <Textarea
                    id="edit-description"
                    rows={4}
                    value={editForm.description}
                    onChange={(e) => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-category">Category *</Label>
                  <Select
                    value={editForm.category}
                    onValueChange={(value) => setEditForm(prev => ({ ...prev, category: value }))}
                  >
                    <SelectTrigger id="edit-category">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
                  <div>
                    <Label htmlFor="edit-is-free-voting" className="text-sm font-medium">Free Voting</Label>
                    <p className="text-xs text-muted-foreground">Allow voters to cast votes at no cost</p>
                  </div>
                  <Switch
                    id="edit-is-free-voting"
                    checked={editForm.is_free_voting}
                    onCheckedChange={(checked) => setEditForm(prev => ({ ...prev, is_free_voting: checked }))}
                  />
                </div>

                {editForm.is_free_voting ? (
                  <p className="text-sm text-muted-foreground">
                    This contest is free for voters. No payment or wallet balance is required.
                  </p>
                ) : (
                <>
                <div className="space-y-2">
                  <Label>Currency *</Label>
                  <CurrencySelector
                    value={editForm.vote_currency}
                    onValueChange={(value) => setEditForm(prev => ({ ...prev, vote_currency: value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-vote-price">Vote Price (per vote) *</Label>
                  <Input
                    id="edit-vote-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editForm.vote_price}
                    onChange={(e) => setEditForm(prev => ({ ...prev, vote_price: Number(e.target.value) }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Standard price per vote on contest pages and reports.
                  </p>
                </div>

                <div className="space-y-3">
                  <Label>Voting Options ({getCurrencySymbol(editForm.vote_currency)}) *</Label>
                  <p className="text-xs text-muted-foreground">
                    Bundles at checkout (votes + total bundle price). Drag to rearrange the order voters see.
                  </p>
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleVoteOptionDragEnd}
                  >
                    <SortableContext
                      items={voteOptions.map((option) => option.clientId)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-3">
                        {voteOptions.map((option, index) => (
                          <SortableVoteOptionRow
                            key={option.clientId}
                            option={option}
                            index={index}
                            canRemove={voteOptions.length > 1}
                            onChange={handleVoteOptionChange}
                            onRemove={removeVoteOption}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                  <Button type="button" variant="secondary" onClick={addVoteOption}>
                    <PlusCircle className="h-4 w-4 mr-2" />
                    Add Voting Option
                  </Button>
                </div>
                </>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <ImageUpload
                    bucket="contest-images"
                    value={editForm.image_url}
                    onChange={(url) => setEditForm(prev => ({ ...prev, image_url: url }))}
                    label="Contest Banner Image (Desktop)"
                    description="Recommended size: 1920 × 720 px (widescreen)"
                  />
                  <ImageUpload
                    bucket="contest-images"
                    value={editForm.mobile_image_url}
                    onChange={(url) => setEditForm(prev => ({ ...prev, mobile_image_url: url }))}
                    label="Contest Banner Image (Mobile)"
                    description="Recommended size: 1080 × 720 px. Falls back to desktop if empty."
                    previewClassName="aspect-[3/2]"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Schedule</CardTitle>
                <CardDescription>Update contest dates</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="edit-start-date">Start Date *</Label>
                    <Input
                      id="edit-start-date"
                      type="datetime-local"
                      value={editForm.start_date}
                      onChange={(e) => setEditForm(prev => ({ ...prev, start_date: e.target.value }))}
                    />
                  </div>

                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="edit-end-date">End Date *</Label>
                    <Input
                      id="edit-end-date"
                      type="datetime-local"
                      value={editForm.end_date}
                      onChange={(e) => setEditForm(prev => ({ ...prev, end_date: e.target.value }))}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Voting Display</CardTitle>
                <CardDescription>Control how standing is shown on contestant cards and leaderboards</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-3">
                  <Label>Public vote display</Label>
                  <p className="text-sm text-muted-foreground">
                    Choose whether voters see exact vote totals or relative progress bars on contestant cards and leaderboards.
                  </p>
                  <RadioGroup
                    value={editForm.vote_display_mode}
                    onValueChange={(value) =>
                      setEditForm((prev) => ({
                        ...prev,
                        vote_display_mode: normalizeVoteDisplayMode(value),
                      }))
                    }
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <label
                      htmlFor="vote-display-count"
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                        editForm.vote_display_mode === 'count' ? 'border-primary bg-primary/5' : ''
                      }`}
                    >
                      <RadioGroupItem value="count" id="vote-display-count" className="mt-0.5" />
                      <div className="space-y-1">
                        <span className="font-medium">Vote counts</span>
                        <p className="text-xs text-muted-foreground">
                          Show numeric totals (e.g. 12,450 votes) on each contestant.
                        </p>
                      </div>
                    </label>
                    <label
                      htmlFor="vote-display-progress"
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                        editForm.vote_display_mode === 'progress_bar' ? 'border-primary bg-primary/5' : ''
                      }`}
                    >
                      <RadioGroupItem value="progress_bar" id="vote-display-progress" className="mt-0.5" />
                      <div className="space-y-1">
                        <span className="font-medium">Progress bar</span>
                        <p className="text-xs text-muted-foreground">
                          Show relative standing with bars; hide exact vote numbers on public pages.
                        </p>
                      </div>
                    </label>
                  </RadioGroup>
                </div>

                <div className="flex items-center justify-between border-t pt-6">
                  <div className="space-y-0.5">
                    <Label htmlFor="live-voting">Live Voting (Real-time)</Label>
                    <p className="text-sm text-muted-foreground">
                      When enabled, standings update in real-time for all viewers with live animations.
                    </p>
                  </div>
                  <Switch
                    id="live-voting"
                    checked={editForm.is_live_voting}
                    onCheckedChange={(checked) => setEditForm(prev => ({ ...prev, is_live_voting: checked }))}
                  />
                </div>
                {editForm.is_live_voting && (
                  <div className="flex items-center justify-between border-t pt-6">
                    <div className="space-y-0.5">
                      <Label htmlFor="live-voting-show-votes">Show contestant votes</Label>
                      <p className="text-sm text-muted-foreground">
                        On the Present Live Leaderboard, show vote totals or progress. Off shows ranks only.
                      </p>
                    </div>
                    <Switch
                      id="live-voting-show-votes"
                      checked={editForm.live_voting_show_votes}
                      onCheckedChange={(checked) => setEditForm(prev => ({ ...prev, live_voting_show_votes: checked }))}
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Live Stream */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Video className="h-5 w-5" />
                  Live Stream
                </CardTitle>
                <CardDescription>
                  Embed a YouTube or Twitch live stream for your contest
                </CardDescription>
              </CardHeader>
              <CardContent>
                <LiveStreamEmbed
                  streamUrl={editForm.stream_url}
                  platform={editForm.stream_platform}
                  isEditable={true}
                  onStreamChange={(url, platform) => setEditForm(prev => ({ 
                    ...prev, 
                    stream_url: url, 
                    stream_platform: platform 
                  }))}
                />
              </CardContent>
            </Card>

            {/* Branding */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ContestBrandingForm
                values={{
                  custom_slug: editForm.custom_slug,
                  brand_primary_color: editForm.brand_primary_color,
                  brand_secondary_color: editForm.brand_secondary_color,
                  brand_logo_url: editForm.brand_logo_url,
                }}
                onChange={(field, value) => setEditForm(prev => ({ ...prev, [field]: value }))}
                contestId={id}
              />
              
              {/* Live Branding Preview */}
              <BrandingPreview
                contestTitle={editForm.title || contest.title}
                brandLogoUrl={editForm.brand_logo_url}
                primaryColor={editForm.brand_primary_color}
                secondaryColor={editForm.brand_secondary_color}
                voteDisplayMode={editForm.vote_display_mode}
                contestants={contestants?.slice(0, 3).map((c: any) => ({
                  name: c.name,
                  photo_url: c.photo_url,
                  vote_count: c.vote_count,
                })) || []}
              />
            </div>

            {/* Embed Code Generator */}
            {contest && (
              <ContestEmbedGenerator contestId={contest.id} contestTitle={contest.title} />
            )}

            <div className="flex justify-end">
              <Button onClick={handleSaveContestDetails} disabled={updateContest.isPending}>
                <Save className="mr-2 h-4 w-4" />
                {updateContest.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </TabsContent>
        </Tabs>

        {/* Share Card Generator */}
        {shareCardContestant && contest && (
          <ShareCardGenerator
            open={!!shareCardContestant}
            onOpenChange={(open) => !open && setShareCardContestant(null)}
            contestant={shareCardContestant}
            contest={{
              id: contest.id,
              title: contest.title,
              brand_primary_color: (contest as any).brand_primary_color,
              brand_logo_url: (contest as any).brand_logo_url,
            }}
          />
        )}

        {/* Edit Contestant Dialog */}
        <Dialog open={isEditContestantOpen} onOpenChange={setIsEditContestantOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Contestant</DialogTitle>
            </DialogHeader>
            {editingContestant && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Name *</Label>
                  <Input
                    placeholder="Contestant name"
                    value={editingContestant.name}
                    onChange={(e) => setEditingContestant((prev: any) => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Bio</Label>
                  <Textarea
                    placeholder="Short bio..."
                    value={editingContestant.bio}
                    onChange={(e) => setEditingContestant((prev: any) => ({ ...prev, bio: e.target.value }))}
                  />
                </div>
                <ImageUpload
                  bucket="contestant-images"
                  value={editingContestant.photo_url}
                  onChange={(url) => setEditingContestant((prev: any) => ({ ...prev, photo_url: url }))}
                  label="Photo"
                />
                <div className="space-y-2">
                  <Label>Performance/Entry</Label>
                  <Input
                    placeholder="e.g., Song title, routine name"
                    value={editingContestant.performance}
                    onChange={(e) => setEditingContestant((prev: any) => ({ ...prev, performance: e.target.value }))}
                  />
                </div>
                {(contest as any)?.contest_type === 'category' && contestCategories && contestCategories.length > 0 && (
                  <div className="space-y-2">
                    <Label>Category *</Label>
                    <Select
                      value={editingContestant.category_id || ''}
                      onValueChange={(value) => setEditingContestant((prev: any) => ({ ...prev, category_id: value }))}
                      required
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {contestCategories.map((cat) => (
                          <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <Button onClick={handleSaveContestant} className="w-full" disabled={updateContestant.isPending}>
                  {updateContestant.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Contestant</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete <strong>{contestantToDelete?.name}</strong>? 
                This action cannot be undone. All votes for this contestant will also be removed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setContestantToDelete(null)}>
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteContestant}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deleteContestant.isPending ? 'Deleting...' : 'Delete'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Bulk Delete Confirmation Dialog */}
        <AlertDialog open={isBulkDeleteDialogOpen} onOpenChange={setIsBulkDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {selectedContestants.size} Contestant(s)</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete {selectedContestants.size} contestant(s)? 
                This action cannot be undone. All votes for these contestants will also be removed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleBulkDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {bulkDeleteContestants.isPending ? 'Deleting...' : `Delete ${selectedContestants.size} Contestant(s)`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {contest && (
          <ContestQRDialog
            open={contestQrOpen}
            onOpenChange={setContestQrOpen}
            contestId={contest.id}
            contestTitle={contest.title}
            customSlug={(contest as any)?.custom_slug || null}
          />
        )}
      </div>
    </OrganizationLayout>
  );
};

export default ContestManagement;
