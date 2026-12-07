import React, { useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CountdownTimer } from '@/components/ui/countdown-timer';
import { ShareButtons } from '@/components/ui/share-buttons';
import { FollowButton } from '@/components/FollowButton';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { LiveContestView } from '@/components/live/LiveContestView';
import { LiveVotingWidget } from '@/components/live/LiveVotingWidget';
import PaymentModal from '@/components/PaymentModal';
import CurrencyDisplay from '@/components/ui/currency-display';
import CurrencySelector, { currencies, useConversionDisplay, formatCurrency, getCurrencySymbol } from '@/components/ui/currency-selector';
import LiveRatesIndicator from '@/components/ui/live-rates-indicator';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Trophy, User, Vote, ExternalLink, Radio, LayoutGrid, ArrowRightLeft } from 'lucide-react';
import ContestantFilter, { filterContestants } from '@/components/ContestantFilter';
import { createSlug, getContestShareUrl, getSocialOgImageUrl } from '@/lib/urlHelpers';
import { getContestVotingStatus, getVotingNotOpenMessage } from '@/lib/contestVoting';
import { useContestVoteOptions, useVote } from '@/hooks/useContests';
import { ContestantVoteDisplay } from '@/components/contest/ContestantVoteDisplay';
import { VoteSuccessContent } from '@/components/contest/VoteSuccessContent';
import { GuestVoteEmailField } from '@/components/contest/GuestVoteEmailField';
import { normalizeVoteDisplayMode } from '@/lib/voteDisplay';

const PublicContest = () => {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const { convert, isLive, rates, lastUpdated } = useConversionDisplay();
  const vote = useVote();
  
  // Voting state
  const [selectedContestant, setSelectedContestant] = useState<any>(null);
  const [voteQuantity, setVoteQuantity] = useState(1);
  const [voteQuantityDraft, setVoteQuantityDraft] = useState<string>('');
  const [isVoteSelectionOpen, setIsVoteSelectionOpen] = useState(false);
  const [freeVoteSuccess, setFreeVoteSuccess] = useState(false);
  const [guestEmail, setGuestEmail] = useState('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'live' | 'standard'>('standard');
  const [paymentCurrency, setPaymentCurrency] = useState<string>('');

  // Fetch contest by slug
  const { data: contest, isLoading: contestLoading } = useQuery({
    queryKey: ['public-contest', slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select('*')
        .eq('custom_slug', slug)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    enabled: !!slug,
  });

  // Fetch contestants
  const { data: contestants, isLoading: contestantsLoading } = useQuery({
    queryKey: ['public-contestants', contest?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contestants')
        .select('*')
        .eq('contest_id', contest!.id)
        .order('vote_count', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!contest?.id,
  });
  const { data: contestVoteOptions = [] } = useContestVoteOptions(contest?.id || '');

  // Brand colors with fallbacks
  const primaryColor = contest?.brand_primary_color || '#7c3aed';
  const secondaryColor = contest?.brand_secondary_color || '#f97316';
  const voteDisplayMode = normalizeVoteDisplayMode(contest?.vote_display_mode);
  const leaderboardMaxVotes = useMemo(() => {
    if (!contestants?.length) return 1;
    return Math.max(...contestants.map((c) => c.vote_count), 1);
  }, [contestants]);

  // Generate CSS variables for branding
  const brandStyles = useMemo(() => ({
    '--brand-primary': primaryColor,
    '--brand-secondary': secondaryColor,
  } as React.CSSProperties), [primaryColor, secondaryColor]);

  const { hasNotStarted, isEnded, isVotingLocked, shortVoteButtonLabel } = getContestVotingStatus(contest);
  const contestUrl = `https://www.useqiv.com/c/${slug}`;
  const contestCurrency = contest?.vote_currency || 'NGN';
  // Ensure absolute URL for OG image
  const ogImage = getSocialOgImageUrl(contest?.image_url);
  const contestShareUrl = contest
    ? getContestShareUrl(contest.custom_slug || contest.id, true)
    : contestUrl;
  const normalizedVoteOptions = useMemo(() => {
    if (contestVoteOptions.length > 0) {
      // Preserve org-defined sort_order from useContestVoteOptions
      return contestVoteOptions.map((option) => ({
        vote_quantity: Number(option.vote_quantity),
        price: Number(option.price),
      }));
    }
    const fallbackQuantity = Math.max(1, Number(contest?.vote_amount ?? 1));
    return [{ vote_quantity: fallbackQuantity, price: Number(contest?.vote_price ?? 1) * fallbackQuantity }];
  }, [contestVoteOptions, contest?.vote_amount, contest?.vote_price]);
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
  const isFreeVoting = Boolean(contest?.is_free_voting);
  const isCategoryBased = contest?.contest_type === 'category';
  
  // Calculate converted amount for payment
  const effectivePaymentCurrency = paymentCurrency || contestCurrency;
  const convertedAmount = useMemo(() => {
    if (effectivePaymentCurrency === contestCurrency) return totalAmount;
    return convert(totalAmount, contestCurrency, effectivePaymentCurrency);
  }, [totalAmount, contestCurrency, effectivePaymentCurrency, rates]);

  // Filter contestants based on search term
  const filteredContestants = useMemo(() => {
    return filterContestants(contestants || [], searchTerm);
  }, [contestants, searchTerm]);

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
    setPaymentCurrency(''); // Reset to contest currency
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

  const closeVoteDialog = (open: boolean) => {
    setIsVoteSelectionOpen(open);
    if (!open) {
      setFreeVoteSuccess(false);
      setGuestEmail('');
      setVoteQuantity(normalizedVoteOptions[0]?.vote_quantity || 1);
      setVoteQuantityDraft('');
    }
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
        paymentMethod: 'free',
        currency: contestCurrency,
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

  if (contestLoading) {
    return (
      <div className="min-h-screen bg-background" style={brandStyles}>
        <div className="container mx-auto px-4 py-8">
          <Skeleton className="h-8 w-48 mb-4" />
          <Skeleton className="h-64 w-full mb-6" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-48 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!contest) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center py-12">
          <Trophy className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Contest not found</h2>
          <p className="text-muted-foreground mb-4">This contest may not exist or is no longer active.</p>
          <Link to="/">
            <Button variant="outline">Go to Home</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{contest.title} | Useqiv</title>
        <meta name="description" content={contest.description || `Vote now in ${contest.title}`} />
        
        <meta property="og:type" content="website" />
        <meta property="og:url" content={contestUrl} />
        <meta property="og:title" content={contest.title} />
        <meta property="og:description" content={contest.description || `Vote now in ${contest.title}`} />
        {ogImage && <meta property="og:image" content={ogImage} />}
        {ogImage && <meta property="og:image:width" content="1200" />}
        {ogImage && <meta property="og:image:height" content="630" />}
        <meta property="og:site_name" content="USEQIV" />
        
        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content={contestUrl} />
        <meta name="twitter:title" content={contest.title} />
        <meta name="twitter:description" content={contest.description || `Vote now in ${contest.title}`} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
        
        {/* Canonical URL */}
        <link rel="canonical" href={contestUrl} />
      </Helmet>

      <div className="min-h-screen bg-background" style={brandStyles}>
        {/* Header with branding */}
        <header 
          className="py-4 px-6"
          style={{ backgroundColor: primaryColor }}
        >
          <div className="container mx-auto flex items-center justify-between">
            {contest.brand_logo_url ? (
              <img 
                src={contest.brand_logo_url} 
                alt="Contest Logo" 
                className="h-10 object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-white">
                <Trophy className="h-6 w-6" />
                <span className="font-bold text-lg">Useqiv</span>
              </div>
            )}
            {user ? (
              <Link to="/dashboard">
                <Button 
                  variant="secondary" 
                  size="sm"
                  className="text-foreground"
                >
                  Dashboard
                </Button>
              </Link>
            ) : (
              <Link to="/auth">
                <Button 
                  variant="secondary" 
                  size="sm"
                  className="text-foreground"
                >
                  Login / Sign Up
                </Button>
              </Link>
            )}
          </div>
        </header>

        <main className="container mx-auto px-4 py-8">
          {/* Contest Header */}
          <Card className="mb-8 overflow-hidden">
            <div className="relative h-80 md:h-[720px] bg-secondary overflow-hidden">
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
                <div 
                  className="h-full w-full flex items-center justify-center"
                  style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
                >
                  <Trophy className="h-24 w-24 text-white/50" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-background/90 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <Badge 
                  className="mb-2"
                  style={{ backgroundColor: secondaryColor }}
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
              {contest.is_live_voting && !isEnded && !hasNotStarted && (
                <div className="absolute top-4 left-4">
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
                  <p className="text-xl font-bold">₦{Number(contest.vote_price).toLocaleString()}</p>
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

          {/* Live Voting Mode Toggle - visible in both Live and Grid */}
          {contest.is_live_voting && !contestantsLoading && contestants && contestants.length > 0 && (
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

          {/* Live Contest View */}
          {contest.is_live_voting && viewMode === 'live' && !contestantsLoading && contestants && contestants.length > 0 ? (
            <LiveContestView
              contestId={contest.id}
              contestTitle={contest.title}
              contestCustomSlug={contest.custom_slug}
              streamUrl={contest.stream_url}
              streamPlatform={contest.stream_platform as any}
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
          /* Contestants - Standard / Grid View */
          <div className="space-y-4">
            {contest.is_live_voting && contestants && contestants.length > 0 && (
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
            {contestantsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-64 w-full" />
                ))}
              </div>
            ) : filteredContestants && filteredContestants.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredContestants.map((contestant, index) => (
                  <Card 
                    key={contestant.id} 
                    className="overflow-hidden hover:shadow-lg transition-shadow"
                  >
                    <div className="relative h-48 bg-secondary">
                      {contestant.photo_url ? (
                        <img 
                          src={contestant.photo_url} 
                          alt={contestant.name} 
                          className="h-full w-full object-cover" 
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center">
                          <User className="h-16 w-16 text-muted-foreground" />
                        </div>
                      )}
                      {index < 3 && (
                        <div className="absolute top-2 left-2">
                          <Badge 
                            style={{ 
                              backgroundColor: index === 0 ? '#eab308' : index === 1 ? '#9ca3af' : '#b45309'
                            }}
                          >
                            #{index + 1}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <CardContent className="p-4">
                      <h3 className="font-semibold text-lg">{contestant.name}</h3>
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
                      <div className="grid grid-cols-2 gap-2 mt-4">
                        <Link
                          to={`/c/${slug}/contestant/${createSlug(contestant.name)}`}
                          className="w-full"
                        >
                          <Button variant="outline" className="w-full">
                            View Profile
                          </Button>
                        </Link>
                        <Button
                          className="w-full"
                          style={{ backgroundColor: primaryColor }}
                          disabled={isVotingLocked}
                          onClick={() => handleVoteClick(contestant)}
                        >
                          {shortVoteButtonLabel}
                        </Button>
                      </div>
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
          )}

          {/* Call to Action - only show for non-authenticated users */}
          {!user && (
            <Card className="mt-8 p-6 text-center" style={{ borderColor: primaryColor }}>
              <h3 className="text-xl font-bold mb-2">Create an account for easier voting!</h3>
              <p className="text-muted-foreground mb-4">
                Sign up to track your votes and get notified about contest updates.
              </p>
              <div className="flex gap-4 justify-center">
                <Link to="/auth">
                  <Button style={{ backgroundColor: primaryColor }}>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Login / Sign Up
                  </Button>
                </Link>
              </div>
            </Card>
          )}
        </main>

        {/* Footer */}
        <footer className="py-6 px-4 border-t border-border mt-8">
          <div className="container mx-auto text-center text-sm text-muted-foreground">
            Powered by <Link to="/" className="font-semibold hover:underline" style={{ color: primaryColor }}>Useqiv</Link>
          </div>
        </footer>
      </div>

      {/* Vote Selection Sheet */}
      <Sheet open={isVoteSelectionOpen} onOpenChange={closeVoteDialog}>
        <SheetContent
          side="bottom"
          className="inset-x-0 w-full max-w-none p-0 gap-0 rounded-t-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        >
          <SheetHeader className="px-4 pt-4 pb-2 pr-12 text-left shrink-0">
            <SheetTitle className="text-base leading-snug">
              {freeVoteSuccess ? 'Vote confirmed' : `Vote for ${selectedContestant?.name}`}
            </SheetTitle>
            {!freeVoteSuccess && (
              <SheetDescription>
                {isFreeVoting
                  ? 'Cast your free vote for this contestant'
                  : 'Select the number of votes you want to cast'}
              </SheetDescription>
            )}
          </SheetHeader>

          {freeVoteSuccess && selectedContestant ? (
            <div className="px-4 pb-4 overflow-y-auto">
              <VoteSuccessContent
                contestantName={selectedContestant.name}
                onDone={() => closeVoteDialog(false)}
                primaryColor={primaryColor}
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
                          style={voteQuantity === option.vote_quantity ? { backgroundColor: primaryColor } : undefined}
                        >
                          {option.vote_quantity.toLocaleString()}
                        </Button>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium" htmlFor="custom-vote-quantity-public">
                        Custom votes (minimum {minimumVoteQuantity})
                      </label>
                      <p className="text-xs text-muted-foreground">
                        Enter any number of votes at least {minimumVoteQuantity}.
                      </p>
                      <Input
                        id="custom-vote-quantity-public"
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

                {!isFreeVoting && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium flex items-center gap-2">
                        <ArrowRightLeft className="h-4 w-4" />
                        Pay in different currency
                      </label>
                      <LiveRatesIndicator isLive={isLive} lastUpdated={lastUpdated} />
                    </div>
                    <CurrencySelector
                      value={effectivePaymentCurrency}
                      onValueChange={(value) => setPaymentCurrency(value)}
                    />
                    {effectivePaymentCurrency !== contestCurrency && (
                      <p className="text-xs text-muted-foreground">
                        Original price: {formatCurrency(totalAmount, contestCurrency)}
                      </p>
                    )}
                  </div>
                )}

                {isFreeVoting && !user && (
                  <GuestVoteEmailField
                    id="guest-vote-email-public"
                    value={guestEmail}
                    onChange={setGuestEmail}
                  />
                )}

                {!isFreeVoting && !user && (
                  <p className="text-sm text-muted-foreground text-center">
                    You'll need to provide your email address on the next step
                  </p>
                )}
              </div>

              <div className="shrink-0 border-t bg-background px-4 py-3 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    {isFreeVoting
                      ? 'Total Amount'
                      : effectivePaymentCurrency !== contestCurrency
                        ? 'You Pay'
                        : 'Total Amount'}
                  </span>
                  {isFreeVoting ? (
                    <Badge variant="secondary" className="text-base">Free</Badge>
                  ) : (
                    <span className="text-lg font-bold">
                      {formatCurrency(Math.ceil(convertedAmount * 100) / 100, effectivePaymentCurrency)}
                    </span>
                  )}
                </div>
                {!isFreeVoting && effectivePaymentCurrency !== contestCurrency && (
                  <p className="text-xs text-muted-foreground text-right -mt-2">
                    Original {formatCurrency(totalAmount, contestCurrency)} · includes fees
                  </p>
                )}
                <Button
                  className="w-full h-10"
                  onClick={isFreeVoting ? handleFreeVote : handleProceedToPayment}
                  disabled={isFreeVoting ? vote.isPending : voteQuantity < minimumVoteQuantity}
                  style={{ backgroundColor: primaryColor }}
                >
                  {isFreeVoting
                    ? (vote.isPending ? 'Processing...' : 'Cast Vote')
                    : 'Proceed to Payment'}
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Payment Modal */}
      {selectedContestant && contest && (
        <PaymentModal
          open={isPaymentModalOpen}
          onOpenChange={setIsPaymentModalOpen}
          type="vote"
          amount={totalAmount}
          currency={paymentCurrency || contestCurrency}
          originalCurrency={contestCurrency}
          itemDetails={{
            contest_id: contest.id,
            contestant_id: selectedContestant.id,
            vote_quantity: voteQuantity,
            name: selectedContestant.name,
          }}
        />
      )}
    </>
  );
};

export default PublicContest;
