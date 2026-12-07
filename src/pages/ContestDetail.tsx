import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useContest, useContestants, useVote, useMyContestVotes, useContestVoteOptions } from '@/hooks/useContests';
import { useContestCategories, ContestCategory } from '@/hooks/useContestCategories';
import { useRealtimeContestants, useRealtimeContest } from '@/hooks/useRealtimeContestants';
import { LiveContestView } from '@/components/live/LiveContestView';
import { LiveVotingWidget } from '@/components/live/LiveVotingWidget';

import { useWallet, useWalletCurrencyBalances } from '@/hooks/useWallet';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useRecordConversion } from '@/hooks/useInfluencerTracking';
import { ShareButtons, ContestantShareButton } from '@/components/ui/share-buttons';
import { CountdownTimer } from '@/components/ui/countdown-timer';
import PaymentModal from '@/components/PaymentModal';
import { FavoriteButton } from '@/components/dashboard/FavoriteButton';
import { FollowButton } from '@/components/FollowButton';
import { formatCurrency } from '@/components/ui/currency-selector';
import CurrencyDisplay from '@/components/ui/currency-display';
import LiveRatesIndicator from '@/components/ui/live-rates-indicator';
import { 
  Trophy, 
  Calendar, 
  Vote, 
  ArrowLeft, 
  User,
  Wallet,
  History,
  Clock,
  ChevronRight,
  Users,
  Radio,
  LayoutGrid,
} from 'lucide-react';
import { format } from 'date-fns';
import { useMemo } from 'react';
import { getContestUrl, getContestantUrl, getContestShareUrl } from '@/lib/urlHelpers';
import { getContestVotingStatus, getVotingNotOpenMessage } from '@/lib/contestVoting';
import ContestantFilter, { filterContestants } from '@/components/ContestantFilter';
import { ContestantVoteDisplay } from '@/components/contest/ContestantVoteDisplay';
import { VoteSuccessContent } from '@/components/contest/VoteSuccessContent';
import { GuestVoteEmailField } from '@/components/contest/GuestVoteEmailField';
import { normalizeVoteDisplayMode } from '@/lib/voteDisplay';

const ContestDetail = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const voteForContestant = searchParams.get('vote');
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: contest, isLoading: contestLoading } = useContest(id || '');
  const { data: contestants, isLoading: contestantsLoading } = useContestants(id || '');
  const { data: contestCategories } = useContestCategories(id || '');
  const { data: contestVoteOptions = [] } = useContestVoteOptions(id || '');
  const { data: myVotes, isLoading: myVotesLoading } = useMyContestVotes(id || '');
  const { data: wallet } = useWallet();
  const { data: currencyBalances } = useWalletCurrencyBalances();
  const vote = useVote();
  const { recordConversion } = useRecordConversion();
  const contestantRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const [highlightedContestant, setHighlightedContestant] = useState<string | null>(null);
  const [pulsingContestants, setPulsingContestants] = useState<Set<string>>(new Set());
  // Category navigation state (for drill-down UX)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  // Payment modal state
  const [selectedContestant, setSelectedContestant] = useState<any>(null);
  const [voteQuantity, setVoteQuantity] = useState(1);
  const [voteQuantityDraft, setVoteQuantityDraft] = useState<string>('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isVoteSelectionOpen, setIsVoteSelectionOpen] = useState(false);
  const [freeVoteSuccess, setFreeVoteSuccess] = useState(false);
  const [guestEmail, setGuestEmail] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  
  // View mode for live voting contests
  const [viewMode, setViewMode] = useState<'live' | 'standard'>('live');

  // Handle vote updates with pulse animation
  const handleVoteUpdate = useCallback((contestantId: string, newVoteCount: number, previousVoteCount: number) => {
    setPulsingContestants(prev => new Set(prev).add(contestantId));
    setTimeout(() => {
      setPulsingContestants(prev => {
        const next = new Set(prev);
        next.delete(contestantId);
        return next;
      });
    }, 1000);
  }, []);

  // Enable real-time updates for live leaderboard
  const { initializeVoteCounts } = useRealtimeContestants(id || '', handleVoteUpdate);
  useRealtimeContest(id || '');

  // Seed realtime vote baselines when contestants load
  useEffect(() => {
    if (contestants && contestants.length > 0) {
      initializeVoteCounts(contestants);
    }
  }, [contestants, initializeVoteCounts]);

  // Brand colors with fallbacks
  const primaryColor = (contest as any)?.brand_primary_color || '#7c3aed';
  const voteDisplayMode = normalizeVoteDisplayMode((contest as any)?.vote_display_mode);
  const leaderboardMaxVotes = useMemo(() => {
    if (!contestants?.length) return 1;
    return Math.max(...contestants.map((c: any) => c.vote_count), 1);
  }, [contestants]);
  const secondaryColor = (contest as any)?.brand_secondary_color || '#f97316';
  const brandLogoUrl = (contest as any)?.brand_logo_url;
  
  // Generate CSS variables for branding
  const brandStyles = useMemo(() => ({
    '--brand-primary': primaryColor,
    '--brand-secondary': secondaryColor,
  } as React.CSSProperties), [primaryColor, secondaryColor]);

  const { hasNotStarted, isEnded, isVotingLocked, voteButtonLabel } = getContestVotingStatus(contest);
  const normalizedVoteOptions = useMemo(() => {
    if (contestVoteOptions.length > 0) {
      // Preserve org-defined sort_order from useContestVoteOptions
      return contestVoteOptions.map((option) => ({
        vote_quantity: Number(option.vote_quantity),
        price: Number(option.price),
      }));
    }
    const fallbackQuantity = Math.max(1, Number((contest as any)?.vote_amount ?? 1));
    return [{ vote_quantity: fallbackQuantity, price: Number(contest?.vote_price ?? 1) * fallbackQuantity }];
  }, [contestVoteOptions, contest, (contest as any)?.vote_amount]);
  const selectedOption = useMemo(
    () =>
      normalizedVoteOptions.find((option) => option.vote_quantity === voteQuantity) || normalizedVoteOptions[0],
    [normalizedVoteOptions, voteQuantity]
  );
  const minimumVoteQuantity = normalizedVoteOptions[0]?.vote_quantity || 1;
  const fallbackUnitPrice = useMemo(() => {
    if (contest?.vote_price) {
      return Number(contest.vote_price);
    }

    const baseOption = normalizedVoteOptions[0];
    if (!baseOption || !baseOption.vote_quantity) return 0;
    return Number(baseOption.price) / Number(baseOption.vote_quantity);
  }, [contest?.vote_price, normalizedVoteOptions]);
  const totalAmount = selectedOption?.vote_quantity === voteQuantity
    ? selectedOption.price
    : voteQuantity * fallbackUnitPrice;
  const isFreeVoting = Boolean((contest as any)?.is_free_voting);

  // Group contestants by category
  const contestantsByCategory = useMemo(() => {
    if (!contestants) return { uncategorized: [] };
    
    const grouped: Record<string, any[]> = {};
    const uncategorized: any[] = [];
    
    contestants.forEach((contestant: any) => {
      if (contestant.category_id && contestCategories) {
        const category = contestCategories.find(c => c.id === contestant.category_id);
        if (category) {
          if (!grouped[category.id]) {
            grouped[category.id] = [];
          }
          grouped[category.id].push(contestant);
        } else {
          uncategorized.push(contestant);
        }
      } else {
        uncategorized.push(contestant);
      }
    });
    
    return { ...grouped, uncategorized };
  }, [contestants, contestCategories]);

  const hasCategories = contestCategories && contestCategories.length > 0 && 
    Object.keys(contestantsByCategory).some(key => key !== 'uncategorized' && contestantsByCategory[key].length > 0);
  const isCategoryBased = (contest as any)?.contest_type === 'category' || hasCategories;

  // Get the selected category object
  const selectedCategory = selectedCategoryId 
    ? contestCategories?.find(c => c.id === selectedCategoryId) 
    : null;
  
  // Get contestants for selected category
  const selectedCategoryContestants = selectedCategoryId 
    ? (contestantsByCategory[selectedCategoryId] || [])
    : [];

  // Filter contestants based on search
  const filteredContestants = useMemo(() => {
    return filterContestants(contestants || [], searchTerm);
  }, [contestants, searchTerm]);

  // Filter contestants in selected category
  const filteredCategoryContestants = useMemo(() => {
    return filterContestants(selectedCategoryContestants, searchTerm);
  }, [selectedCategoryContestants, searchTerm]);

  // Filter uncategorized contestants
  const filteredUncategorized = useMemo(() => {
    return filterContestants(contestantsByCategory.uncategorized || [], searchTerm);
  }, [contestantsByCategory.uncategorized, searchTerm]);

  // Handle auto-scroll and highlight when vote parameter is present
  useEffect(() => {
    if (voteForContestant && contestants && contestants.length > 0) {
      const targetContestant = contestants.find((c: any) => c.id === voteForContestant);
      if (targetContestant) {
        setHighlightedContestant(voteForContestant);
        
        setTimeout(() => {
          const element = contestantRefs.current[voteForContestant];
          if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 300);

        setTimeout(() => {
          setHighlightedContestant(null);
        }, 3000);
      }
    }
  }, [voteForContestant, contestants]);

  const handleVoteClick = (contestant: any) => {
    if (isEnded) {
      toast({
        title: 'Contest Ended',
        description: 'This contest has ended. Voting is no longer available.',
        variant: 'destructive',
      });
      return;
    }
    if (hasNotStarted && contest?.start_date) {
      toast({
        title: 'Voting Not Open Yet',
        description: getVotingNotOpenMessage(contest.start_date),
        variant: 'destructive',
      });
      return;
    }
    setSelectedContestant(contestant);
    setFreeVoteSuccess(false);
    setGuestEmail('');
    setVoteQuantity(isFreeVoting ? 1 : (normalizedVoteOptions[0]?.vote_quantity || 1));
    setVoteQuantityDraft(isFreeVoting ? '1' : '');
    setIsVoteSelectionOpen(true);
  };

  const handleProceedToPayment = () => {
    if (voteQuantity < minimumVoteQuantity) {
      toast({
        title: 'Invalid vote quantity',
        description: `Minimum votes allowed is ${minimumVoteQuantity}.`,
        variant: 'destructive',
      });
      return;
    }

    if (isFreeVoting) {
      handleFreeVote();
      return;
    }

    setIsVoteSelectionOpen(false);
    setIsPaymentModalOpen(true);
  };

  const closeVoteDialog = () => {
    setIsVoteSelectionOpen(false);
    setFreeVoteSuccess(false);
    setGuestEmail('');
    setVoteQuantity(normalizedVoteOptions[0]?.vote_quantity || 1);
    setVoteQuantityDraft('');
  };

  const handleFreeVote = async () => {
    if (!selectedContestant || !contest) return;

    if (!user && !guestEmail.trim()) {
      toast({
        title: 'Email Required',
        description: 'Please enter your email to cast your vote.',
        variant: 'destructive',
      });
      return;
    }

    if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
      toast({
        title: 'Invalid Email',
        description: 'Please enter a valid email address.',
        variant: 'destructive',
      });
      return;
    }

    try {
      await vote.mutateAsync({
        contestantId: selectedContestant.id,
        contestId: contest.id,
        quantity: 1,
        amountPaid: 0,
        currency: contest.vote_currency || 'NGN',
        paymentMethod: 'free',
        guestEmail: user ? undefined : guestEmail,
      });

      setFreeVoteSuccess(true);
    } catch (error: any) {
      toast({
        title: 'Vote Failed',
        description: error.message || 'An error occurred while voting.',
        variant: 'destructive',
      });
    }
  };

  const handleWalletPayment = async () => {
    if (!selectedContestant || !contest) return;
    if (voteQuantity < minimumVoteQuantity) {
      toast({
        title: 'Invalid vote quantity',
        description: `Minimum votes allowed is ${minimumVoteQuantity}.`,
        variant: 'destructive',
      });
      return;
    }

    try {
      await vote.mutateAsync({
        contestantId: selectedContestant.id,
        contestId: contest.id,
        quantity: voteQuantity,
        amountPaid: totalAmount,
        currency: contest.vote_currency || 'NGN',
        paymentMethod: 'wallet',
      });

      if (totalAmount > 0) {
        await recordConversion(totalAmount);
      }

      toast({
        title: 'Vote Successful!',
        description: `You have cast ${voteQuantity} vote(s) for ${selectedContestant.name}.`,
      });

      setIsVoteSelectionOpen(false);
      setVoteQuantity(normalizedVoteOptions[0]?.vote_quantity || 1);
    } catch (error: any) {
      toast({
        title: 'Vote Failed',
        description: error.message || 'An error occurred while voting.',
        variant: 'destructive',
      });
    }
  };

  if (contestLoading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 container mx-auto px-4 py-8">
          <div className="space-y-6">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64 w-full" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-48 w-full" />
              ))}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!contest) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 container mx-auto px-4 py-16 text-center">
          <Trophy className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-semibold">Contest not found</h2>
          <Link to="/contests">
            <Button variant="outline" className="mt-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Contests
            </Button>
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  const contestUrl = (contest as any)?.custom_slug 
    ? `https://www.useqiv.com/c/${(contest as any).custom_slug}` 
    : `https://www.useqiv.com/contests/${id}`;
  const ogDescription = contest?.description || `Vote now in ${contest?.title}`;
  const ogImage = contest?.image_url
    ? (contest.image_url.startsWith('http') ? contest.image_url : `https://www.useqiv.com${contest.image_url}`)
    : '';
  const contestShareUrl = contest
    ? getContestShareUrl((contest as any)?.custom_slug || contest.id, true)
    : contestUrl;

  return (
    <>
      <Helmet>
        <title>{contest.title} | USEQIV</title>
        <meta name="description" content={ogDescription} />
        
        <meta property="og:type" content="website" />
        <meta property="og:url" content={contestUrl} />
        <meta property="og:title" content={contest.title} />
        <meta property="og:description" content={ogDescription} />
        {ogImage && <meta property="og:image" content={ogImage} />}
        {ogImage && <meta property="og:image:width" content="1200" />}
        {ogImage && <meta property="og:image:height" content="630" />}
        <meta property="og:site_name" content="USEQIV" />
        
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={contest.title} />
        <meta name="twitter:description" content={ogDescription} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
        
        <link rel="canonical" href={contestUrl} />
      </Helmet>
    <div className="min-h-screen flex flex-col" style={brandStyles}>
      
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-8 pt-24">
        <div className="space-y-6">
          {/* Back Button */}
          <Link to="/contests">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Contests
            </Button>
          </Link>

        {/* Contest Header */}
        <Card className="overflow-hidden">
          <div className="relative h-80 md:h-[720px] bg-secondary rounded-t-lg overflow-hidden">
            {contest.image_url || contest.mobile_image_url ? (
              <picture>
                {contest.mobile_image_url && (
                  <source media="(max-width: 767px)" srcSet={contest.mobile_image_url} />
                )}
                <img
                  src={contest.image_url || contest.mobile_image_url || ''}
                  alt={contest.title}
                  className="h-full w-full object-cover"
                />
              </picture>
            ) : (
              <div className="h-full w-full flex items-center justify-center" style={{ backgroundColor: primaryColor }}>
                <Trophy className="h-24 w-24 text-white/80" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/40 to-transparent" />
            {/* Brand Logo */}
            {brandLogoUrl && (
              <div className="absolute top-4 left-4">
                <img 
                  src={brandLogoUrl} 
                  alt="Contest Logo" 
                  className="h-10 md:h-12 object-contain bg-background/80 backdrop-blur-sm rounded-lg px-3 py-2"
                />
              </div>
            )}
            <div className="absolute bottom-4 left-4 right-4">
              <Badge 
                className="mb-2" 
                style={{ backgroundColor: primaryColor, color: 'white' }}
              >
                {contest.category}
              </Badge>
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">{contest.title}</h1>
            </div>
            {isEnded && (
              <div className="absolute top-4 right-4">
                <Badge variant="destructive" className="text-lg px-4 py-2">Ended</Badge>
              </div>
            )}
            {hasNotStarted && !isEnded && (
              <div className="absolute top-4 right-4">
                <Badge variant="secondary" className="text-lg px-4 py-2">Voting opens soon</Badge>
              </div>
            )}
            {(contest as any).is_live_voting && !isEnded && !hasNotStarted && (
              <div className="absolute top-4 right-4">
                <Badge className="bg-red-500 text-white animate-pulse text-sm px-3 py-1.5">
                  <Radio className="h-3.5 w-3.5 mr-1.5" />
                  LIVE NOW
                </Badge>
              </div>
            )}
          </div>
          <CardContent className="p-6">
            <div className={`mb-4 flex min-w-0 items-start gap-3 ${isFreeVoting ? 'justify-end' : 'justify-between'}`}>
              {!isFreeVoting && (
              <div className="min-w-0 shrink-0">
                <p className="text-sm text-muted-foreground">Vote Price</p>
                <p className="text-xl font-bold">
                  <CurrencyDisplay 
                    amount={Number(contest.vote_price)} 
                    currency={contest.vote_currency || 'NGN'} 
                    size="md"
                    showBadge
                    showToggle
                  />
                </p>
              </div>
              )}
              <div className="min-w-0 max-w-[65%] shrink">
                <CountdownTimer 
                  endDate={contest.end_date} 
                  startDate={contest.start_date}
                  align="end"
                />
              </div>
            </div>
          {contest.description && (
              <p className="mt-4 text-muted-foreground">{contest.description}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <FollowButton entityType="contest" entityId={contest.id} showCount />
              <ShareButtons 
                title={contest.title} 
                description={contest.description || `Vote now in ${contest.title}`}
                url={contestShareUrl}
              />
            </div>
          </CardContent>
        </Card>

        {/* Live Voting Mode Toggle - visible in both Live and Grid/Standard */}
        {(contest as any).is_live_voting && !contestantsLoading && contestants && contestants.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {!isEnded && !hasNotStarted && (
                <Badge className="bg-red-500 text-white animate-pulse shrink-0">
                  <Radio className="h-3 w-3 mr-1" />
                  LIVE NOW
                </Badge>
              )}
              <span className="font-medium">Live Voting</span>
            </div>
            <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as 'live' | 'standard')} className="w-full sm:w-auto">
              <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex">
                <TabsTrigger value="live" className="flex items-center justify-center gap-1">
                  <Radio className="h-3 w-3" />
                  Live
                </TabsTrigger>
                <TabsTrigger value="standard" className="flex items-center justify-center gap-1">
                  <LayoutGrid className="h-3 w-3" />
                  Grid
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}

        {/* Live Contest View - When live voting is enabled and in live view mode */}
        {(contest as any).is_live_voting && viewMode === 'live' && !contestantsLoading && contestants && contestants.length > 0 ? (
          <LiveContestView
            contestId={contest.id}
            contestTitle={contest.title}
            contestCustomSlug={(contest as any).custom_slug}
            streamUrl={(contest as any).stream_url}
            streamPlatform={(contest as any).stream_platform}
            contestants={contestants}
            totalVotes={contest.total_votes}
            votePrice={Number(contest.vote_price)}
            voteCurrency={contest.vote_currency || 'NGN'}
            isFreeVoting={isFreeVoting}
            isVotingLocked={isVotingLocked}
            primaryColor={primaryColor}
            voteDisplayMode={voteDisplayMode}
            onVoteClick={handleVoteClick}
          />
        ) : (
        /* Contestants / Categories - Standard / Grid View */
        <div className="space-y-4">
          {(contest as any).is_live_voting && contestants && contestants.length > 0 && (
            <LiveVotingWidget
              contestId={contest.id}
              totalVotes={contest.total_votes}
              contestants={[...contestants]
                .sort((a, b) => b.vote_count - a.vote_count)
                .slice(0, 10)}
              isLive={!isEnded && !hasNotStarted}
              voteDisplayMode={voteDisplayMode}
            />
          )}
          {contestantsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-64 w-full" />
              ))}
            </div>
          ) : contestants && contestants.length > 0 ? (
            hasCategories ? (
              // Category-based drill-down navigation
              selectedCategoryId ? (
              // Show contestants in selected category
              <div>
                <Button 
                  variant="ghost" 
                  onClick={() => setSelectedCategoryId(null)} 
                  className="mb-4"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Categories
                </Button>
                
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-xl font-bold" style={{ color: primaryColor }}>
                      {selectedCategory?.name}
                    </h2>
                    {selectedCategory?.description && (
                      <p className="text-muted-foreground mt-1">{selectedCategory.description}</p>
                    )}
                    <p className="text-sm text-muted-foreground mt-2">
                      {filteredCategoryContestants.length} contestant{filteredCategoryContestants.length !== 1 ? 's' : ''}
                      {searchTerm && ` matching "${searchTerm}"`}
                    </p>
                  </div>
                  <ContestantFilter
                    searchTerm={searchTerm}
                    onSearchChange={setSearchTerm}
                  />
                </div>

                {filteredCategoryContestants.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredCategoryContestants.map((contestant: any, index: number) => (
                      <Card 
                        key={contestant.id} 
                        ref={(el) => { contestantRefs.current[contestant.id] = el; }}
                        className={`overflow-hidden transition-all duration-500 ${highlightedContestant === contestant.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[1.02]' : ''} ${pulsingContestants.has(contestant.id) ? 'animate-pulse ring-2 ring-green-500 ring-offset-2 ring-offset-background' : ''}`}
                      >
                        <div className="relative h-48 bg-secondary">
                          {contestant.photo_url ? (
                            <img src={contestant.photo_url} alt={contestant.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <User className="h-16 w-16 text-muted-foreground" />
                            </div>
                          )}
                          {index < 3 && (
                            <div className="absolute top-2 left-2">
                              <Badge className={index === 0 ? 'bg-yellow-500' : index === 1 ? 'bg-gray-400' : 'bg-amber-600'}>
                                #{index + 1}
                              </Badge>
                            </div>
                          )}
                        </div>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-lg">{contestant.name}</h3>
                            <div className="flex items-center gap-1">
                              <FavoriteButton contestantId={contestant.id} />
                              <ContestantShareButton 
                                contestId={id || ''} 
                                contestantId={contestant.id} 
                                contestantName={contestant.name} 
                                contestTitle={contest?.title || ''} 
                                contestCustomSlug={(contest as any)?.custom_slug}
                              />
                            </div>
                          </div>
                          {contestant.bio && (
                            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{contestant.bio}</p>
                          )}
                          <div className="mt-3">
                            <ContestantVoteDisplay
                              mode={voteDisplayMode}
                              voteCount={contestant.vote_count}
                              maxVotes={leaderboardMaxVotes}
                              isPublicVotes={contestant.is_public_votes}
                              primaryColor={primaryColor}
                            />
                          </div>
                          <Button 
                            className="w-full mt-4" 
                            onClick={() => handleVoteClick(contestant)} 
                            disabled={isVotingLocked} 
                            style={!isVotingLocked ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}
                          >
                            {voteButtonLabel}
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <Card className="p-8 text-center">
                    <User className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">No contestants match your search</p>
                    <Button variant="outline" className="mt-3" onClick={() => setSearchTerm('')}>
                      Clear Search
                    </Button>
                  </Card>
                )}
              </div>
              ) : (
                // Show categories list
                <div>
                  <h2 className="text-xl font-bold mb-4">Select a Category</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {contestCategories?.map((category) => {
                      const categoryContestants = contestantsByCategory[category.id] || [];
                      if (categoryContestants.length === 0) return null;
                      
                      return (
                        <Card 
                          key={category.id} 
                          className="cursor-pointer hover:shadow-lg transition-all hover:scale-[1.02] overflow-hidden"
                          onClick={() => setSelectedCategoryId(category.id)}
                        >
                          <CardContent className="p-6">
                            <div className="flex items-center justify-between">
                              <div className="flex-1">
                                <h3 className="font-semibold text-lg" style={{ color: primaryColor }}>
                                  {category.name}
                                </h3>
                                {category.description && (
                                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                                    {category.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 mt-3 text-sm text-muted-foreground">
                                  <Users className="h-4 w-4" />
                                  <span>{categoryContestants.length} contestant{categoryContestants.length !== 1 ? 's' : ''}</span>
                                </div>
                              </div>
                              <ChevronRight className="h-5 w-5 text-muted-foreground" />
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                  
                  {/* Show uncategorized contestants if any */}
                  {contestantsByCategory.uncategorized.length > 0 && (
                    <div className="mt-8">
                      <h3 className="text-lg font-semibold mb-4">Other Contestants</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {contestantsByCategory.uncategorized.map((contestant: any, index: number) => (
                          <Card 
                            key={contestant.id} 
                            ref={(el) => { contestantRefs.current[contestant.id] = el; }}
                            className={`overflow-hidden transition-all duration-500 ${highlightedContestant === contestant.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[1.02]' : ''} ${pulsingContestants.has(contestant.id) ? 'animate-pulse ring-2 ring-green-500 ring-offset-2 ring-offset-background' : ''}`}
                          >
                            <div className="relative h-48 bg-secondary">
                              {contestant.photo_url ? (
                                <img src={contestant.photo_url} alt={contestant.name} className="h-full w-full object-cover" />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center">
                                  <User className="h-16 w-16 text-muted-foreground" />
                                </div>
                              )}
                              {index < 3 && (
                                <div className="absolute top-2 left-2">
                                  <Badge className={index === 0 ? 'bg-yellow-500' : index === 1 ? 'bg-gray-400' : 'bg-amber-600'}>
                                    #{index + 1}
                                  </Badge>
                                </div>
                              )}
                            </div>
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-semibold text-lg">{contestant.name}</h3>
                                <div className="flex items-center gap-1">
                                  <FavoriteButton contestantId={contestant.id} />
                                  <ContestantShareButton 
                                    contestId={id || ''} 
                                    contestantId={contestant.id} 
                                    contestantName={contestant.name} 
                                    contestTitle={contest?.title || ''} 
                                    contestCustomSlug={(contest as any)?.custom_slug}
                                  />
                                </div>
                              </div>
                              {contestant.bio && (
                                <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{contestant.bio}</p>
                              )}
                              <div className="mt-3">
                                <ContestantVoteDisplay
                                  mode={voteDisplayMode}
                                  voteCount={contestant.vote_count}
                                  maxVotes={leaderboardMaxVotes}
                                  isPublicVotes={contestant.is_public_votes}
                                  primaryColor={primaryColor}
                                />
                              </div>
                              <Button 
                                className="w-full mt-4" 
                                onClick={() => handleVoteClick(contestant)} 
                                disabled={isVotingLocked} 
                                style={!isVotingLocked ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}
                              >
                                {voteButtonLabel}
                              </Button>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : (
              // No categories - show all contestants directly
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                  {!isCategoryBased && (
                    <h2 className="text-xl font-bold">Contestants</h2>
                  )}
                  {contestants && contestants.length > 0 && (
                    <ContestantFilter
                      searchTerm={searchTerm}
                      onSearchChange={setSearchTerm}
                    />
                  )}
                </div>
                {filteredContestants.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredContestants.map((contestant, index) => (
                      <Card 
                        key={contestant.id} 
                        ref={(el) => { contestantRefs.current[contestant.id] = el; }}
                        className={`overflow-hidden transition-all duration-500 ${highlightedContestant === contestant.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[1.02]' : ''} ${pulsingContestants.has(contestant.id) ? 'animate-pulse ring-2 ring-green-500 ring-offset-2 ring-offset-background' : ''}`}
                      >
                        <div className="relative h-48 bg-secondary">
                          {contestant.photo_url ? (
                            <img src={contestant.photo_url} alt={contestant.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <User className="h-16 w-16 text-muted-foreground" />
                            </div>
                          )}
                          {index < 3 && (
                            <div className="absolute top-2 left-2">
                              <Badge className={index === 0 ? 'bg-yellow-500' : index === 1 ? 'bg-gray-400' : 'bg-amber-600'}>
                                #{index + 1}
                              </Badge>
                            </div>
                          )}
                        </div>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-lg">{contestant.name}</h3>
                            <div className="flex items-center gap-1">
                              <FavoriteButton contestantId={contestant.id} />
                              <ContestantShareButton 
                                contestId={id || ''} 
                                contestantId={contestant.id} 
                                contestantName={contestant.name} 
                                contestTitle={contest?.title || ''} 
                                contestCustomSlug={(contest as any)?.custom_slug}
                              />
                            </div>
                          </div>
                          {contestant.bio && (
                            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{contestant.bio}</p>
                          )}
                          <div className="mt-3">
                            <ContestantVoteDisplay
                              mode={voteDisplayMode}
                              voteCount={contestant.vote_count}
                              maxVotes={leaderboardMaxVotes}
                              isPublicVotes={contestant.is_public_votes}
                              primaryColor={primaryColor}
                            />
                          </div>
                          <Button 
                            className="w-full mt-4" 
                            onClick={() => handleVoteClick(contestant)} 
                            disabled={isVotingLocked} 
                            style={!isVotingLocked ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}
                          >
                            {voteButtonLabel}
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : contestants && contestants.length > 0 ? (
                  <Card className="p-8 text-center">
                    <User className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">No contestants match your search</p>
                    <Button variant="outline" className="mt-3" onClick={() => setSearchTerm('')}>
                      Clear Search
                    </Button>
                  </Card>
                ) : (
                  <Card className="p-8 text-center">
                    <User className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">No contestants yet</p>
                  </Card>
                )}
              </div>
            )
          ) : (
            <Card className="p-8 text-center">
              <User className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No contestants yet</p>
            </Card>
          )}
        </div>
        )}

        {/* Voting History - Only show for logged in users */}
        {user && (
          <div>
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <History className="h-5 w-5" />
              Your Voting History
            </h2>
            {myVotesLoading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-20 w-full" />
                ))}
              </div>
            ) : myVotes && myVotes.length > 0 ? (
              <div className="space-y-4">
                {/* Summary Stats Card */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card className="p-4">
                    <p className="text-sm text-muted-foreground">Total Votes Cast</p>
                    <p className="text-2xl font-bold">
                      {myVotes.reduce((sum: number, v: any) => sum + v.quantity, 0).toLocaleString()}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-sm text-muted-foreground">Total Spent</p>
                    <p className="text-2xl font-bold">
                      <CurrencyDisplay 
                        amount={myVotes.reduce((sum: number, v: any) => sum + Number(v.amount_paid), 0)} 
                        currency={contest.vote_currency || 'NGN'} 
                        size="lg"
                        showBadge
                        showToggle
                      />
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-sm text-muted-foreground">Transactions</p>
                    <p className="text-2xl font-bold">{myVotes.length}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-sm text-muted-foreground">Contestants Voted</p>
                    <p className="text-2xl font-bold">
                      {new Set(myVotes.map((v: any) => v.contestant_id)).size}
                    </p>
                  </Card>
                </div>

                {/* Vote History List */}
                <Card>
                <CardContent className="p-0">
                  <div className="divide-y">
                    {myVotes.map((vote: any) => (
                      <div key={vote.id} className="flex items-center gap-4 p-4">
                        <div className="h-12 w-12 rounded-full bg-secondary overflow-hidden flex-shrink-0">
                          {vote.contestant?.photo_url ? (
                            <img 
                              src={vote.contestant.photo_url} 
                              alt={vote.contestant.name} 
                              className="h-full w-full object-cover" 
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <User className="h-6 w-6 text-muted-foreground" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">
                            {vote.contestant?.name || 'Unknown Contestant'}
                          </p>
                          <div className="flex items-center gap-3 text-sm text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Vote className="h-3.5 w-3.5" />
                              {vote.quantity} {vote.quantity === 1 ? 'vote' : 'votes'}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {format(new Date(vote.created_at), 'MMM d, yyyy h:mm a')}
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">
                            <CurrencyDisplay
                              amount={Number(vote.amount_paid)}
                              currency={vote.currency || contest.vote_currency || 'NGN'}
                              size="sm"
                              showConversion={false}
                              showBadge
                            />
                          </p>
                          <Badge variant="outline" className="text-xs">
                            {vote.payment_method}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
              </div>
            ) : (
              <Card className="p-6 text-center">
                <Vote className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground">You haven't voted in this contest yet</p>
                <p className="text-sm text-muted-foreground mt-1">Cast your first vote above!</p>
              </Card>
            )}
          </div>
        )}
        </div>
      {isVoteSelectionOpen && selectedContestant && (
        <Sheet open={isVoteSelectionOpen} onOpenChange={(open) => !open && closeVoteDialog()}>
          <SheetContent
            side="bottom"
            className="inset-x-0 w-full max-w-none p-0 gap-0 rounded-t-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <SheetHeader className="px-4 pt-4 pb-2 pr-12 text-left shrink-0">
              <SheetTitle className="text-base leading-snug">
                {freeVoteSuccess ? 'Vote confirmed' : `Vote for ${selectedContestant.name}`}
              </SheetTitle>
            </SheetHeader>

            {freeVoteSuccess ? (
              <div className="px-4 pb-4 overflow-y-auto">
                <VoteSuccessContent
                  contestantName={selectedContestant.name}
                  onDone={closeVoteDialog}
                />
              </div>
            ) : (
              <>
                <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3 space-y-3">
                  {isFreeVoting ? (
                    <p className="text-sm text-muted-foreground">
                      You can cast 1 free vote for this contestant.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-medium">Number of Votes</p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {normalizedVoteOptions.map((option) => (
                          <Button
                            key={option.vote_quantity}
                            variant={voteQuantity === option.vote_quantity ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => {
                              setVoteQuantity(option.vote_quantity);
                              setVoteQuantityDraft(String(option.vote_quantity));
                            }}
                            className="h-8 px-1 text-xs font-medium tabular-nums"
                          >
                            {option.vote_quantity.toLocaleString()}
                          </Button>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium" htmlFor="custom-vote-quantity-detail">
                          Custom votes (minimum {minimumVoteQuantity})
                        </label>
                        <p className="text-xs text-muted-foreground">
                          Enter any number of votes at least {minimumVoteQuantity}.
                        </p>
                        <Input
                          id="custom-vote-quantity-detail"
                          type="number"
                          min={1}
                          step={1}
                          value={voteQuantityDraft}
                          placeholder={String(minimumVoteQuantity)}
                          onChange={(event) => {
                            const next = event.target.value;
                            setVoteQuantityDraft(next);

                            if (!next) return;
                            const parsed = Math.floor(Number(next));
                            if (!Number.isFinite(parsed) || parsed <= 0) return;
                            setVoteQuantity(parsed);
                          }}
                        />
                      </div>
                    </>
                  )}

                  {isFreeVoting && !user && (
                    <GuestVoteEmailField
                      id="guest-vote-email-detail"
                      value={guestEmail}
                      onChange={setGuestEmail}
                    />
                  )}

                  {!isFreeVoting && user && (() => {
                    const voteCurrency = contest.vote_currency || 'NGN';
                    const currencyBalance = currencyBalances?.find(b => b.currency === voteCurrency)?.balance || 0;
                    return (
                      <div className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex items-center gap-2">
                          <Wallet className="h-4 w-4" />
                          <span className="text-sm">Wallet Balance ({voteCurrency})</span>
                        </div>
                        <span className="font-medium">{formatCurrency(currencyBalance, voteCurrency)}</span>
                      </div>
                    );
                  })()}
                </div>

                <div className="shrink-0 border-t bg-background px-4 py-3 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Total Amount</span>
                    {isFreeVoting ? (
                      <Badge variant="secondary">Free</Badge>
                    ) : (
                      <CurrencyDisplay amount={totalAmount} currency={contest.vote_currency || 'NGN'} className="text-lg font-bold" />
                    )}
                  </div>

                  {isFreeVoting ? (
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={closeVoteDialog} className="flex-1 h-10">
                        Cancel
                      </Button>
                      <Button onClick={handleFreeVote} disabled={vote.isPending} className="flex-1 h-10">
                        {vote.isPending ? 'Processing...' : 'Cast Vote'}
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <Button variant="outline" onClick={() => setIsVoteSelectionOpen(false)} className="flex-1 h-10">
                          Cancel
                        </Button>
                        {user && wallet && (() => {
                          const voteCurrency = contest.vote_currency || 'NGN';
                          const currencyBalance = currencyBalances?.find(b => b.currency === voteCurrency)?.balance || 0;
                          return currencyBalance >= totalAmount;
                        })() && (
                          <Button onClick={handleWalletPayment} disabled={vote.isPending || voteQuantity < minimumVoteQuantity} className="flex-1 h-10">
                            {vote.isPending ? 'Processing...' : 'Pay with Wallet'}
                          </Button>
                        )}
                      </div>
                      <Button
                        variant={user && wallet && (() => {
                          const voteCurrency = contest.vote_currency || 'NGN';
                          const currencyBalance = currencyBalances?.find(b => b.currency === voteCurrency)?.balance || 0;
                          return currencyBalance >= totalAmount;
                        })() ? 'outline' : 'default'}
                        onClick={handleProceedToPayment}
                        disabled={voteQuantity < minimumVoteQuantity}
                        className="w-full h-10"
                      >
                        Pay with Card/Bank/Crypto
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}
          </SheetContent>
        </Sheet>
      )}

      {/* Payment Modal for external payments */}
      {selectedContestant && contest && (
        <PaymentModal
          open={isPaymentModalOpen}
          onOpenChange={setIsPaymentModalOpen}
          type="vote"
          amount={totalAmount}
          currency={(contest as any).vote_currency || 'NGN'}
          itemDetails={{
            contest_id: contest.id,
            contestant_id: selectedContestant.id,
            vote_quantity: voteQuantity,
            name: selectedContestant.name,
          }}
        />
      )}
      </main>
      <Footer />
    </div>
    </>
  );
};

export default ContestDetail;
