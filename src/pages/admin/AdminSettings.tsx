import React, { useState, useEffect } from 'react';
import AdminLayout from '@/components/layout/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePlatformSettings, useUpdatePlatformSetting } from '@/hooks/useAdminData';
import { Settings, CreditCard, Percent, Wallet, Bitcoin, Mail, Loader2, CheckCircle, XCircle, RefreshCw, Receipt, Download, CalendarIcon, TrendingUp, DollarSign, ShoppingCart, Ticket, ArrowUpDown, AlertTriangle, Shield, Database, ShieldCheck, Users } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { format, subDays, startOfDay, endOfDay } from 'date-fns';
import { exportToCsv, formatDateForExport, formatCurrencyForExport } from '@/lib/exportCsv';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import DatabaseBackupManager from '@/components/admin/DatabaseBackupManager';
import { FraudRulesManager } from '@/components/admin/FraudRulesManager';
import { AdminRoleManager } from '@/components/admin/AdminRoleManager';
import AdminCurrencyAmountsSummary from '@/components/admin/AdminCurrencyAmountsSummary';
import CurrencyDisplay from '@/components/ui/currency-display';
import { aggregateTransactionsByTypeAndCurrency } from '@/lib/revenueByCurrency';

const AdminSettings: React.FC = () => {
  const { data: settings, isLoading } = usePlatformSettings();
  const updateSetting = useUpdatePlatformSetting();
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<{
    connected: boolean;
    message: string;
    balance?: { currency: string; available_balance: number };
    test_mode?: boolean;
  } | null>(null);

  // Flutterwave form state
  const [flutterwaveForm, setFlutterwaveForm] = useState({
    public_key: '',
    secret_key: '',
    encryption_key: '',
    webhook_secret: '',
    currencies: '',
    default_currency: '',
  });
  const [flutterwaveFormDirty, setFlutterwaveFormDirty] = useState(false);
  const [isSavingFlutterwave, setIsSavingFlutterwave] = useState(false);
  const [flutterwaveErrors, setFlutterwaveErrors] = useState<Record<string, string>>({});
  const [bachsForm, setBachsForm] = useState({ secret_key: '', webhook_secret: '' });
  const [bachsFormDirty, setBachsFormDirty] = useState(false);
  const [isSavingBachs, setIsSavingBachs] = useState(false);
  const [bachsErrors, setBachsErrors] = useState<Record<string, string>>({});
  const [isTestingBachs, setIsTestingBachs] = useState(false);
  const [bachsConnectionStatus, setBachsConnectionStatus] = useState<{
    connected: boolean;
    message: string;
    environment?: string;
  } | null>(null);
  const [gatewaySwitchTarget, setGatewaySwitchTarget] = useState<'flutterwave' | 'bachs' | null>(null);
  const [isSwitchingGateway, setIsSwitchingGateway] = useState(false);

  // Initialize Flutterwave form when settings load
  React.useEffect(() => {
    if (settings) {
      setFlutterwaveForm({
        public_key: settings.find(s => s.setting_key === 'flutterwave_public_key')?.setting_value || '',
        secret_key: settings.find(s => s.setting_key === 'flutterwave_secret_key')?.setting_value || '',
        encryption_key: settings.find(s => s.setting_key === 'flutterwave_encryption_key')?.setting_value || '',
        webhook_secret: settings.find(s => s.setting_key === 'flutterwave_webhook_secret')?.setting_value || '',
        currencies: settings.find(s => s.setting_key === 'flutterwave_currencies')?.setting_value || 'NGN, USD',
        default_currency: settings.find(s => s.setting_key === 'flutterwave_default_currency')?.setting_value || 'NGN',
      });
      setFlutterwaveFormDirty(false);
    }
  }, [settings]);

  // Validate Flutterwave API keys
  const validateFlutterwaveKeys = (): boolean => {
    const errors: Record<string, string> = {};
    
    // Public key validation - should start with FLWPUBK (live: FLWPUBK-xxx-X, test: FLWPUBK_TEST-xxx-X)
    if (flutterwaveForm.public_key && !/^FLWPUBK[_A-Za-z0-9-]+$/i.test(flutterwaveForm.public_key)) {
      errors.public_key = 'Invalid format. Should start with FLWPUBK';
    }
    
    // Secret key validation - should start with FLWSECK (live: FLWSECK-xxx-X, test: FLWSECK_TEST-xxx-X)
    if (flutterwaveForm.secret_key && !/^FLWSECK[_A-Za-z0-9-]+$/i.test(flutterwaveForm.secret_key)) {
      errors.secret_key = 'Invalid format. Should start with FLWSECK';
    }
    
    setFlutterwaveErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleFlutterwaveFormChange = (field: string, value: string) => {
    setFlutterwaveForm(prev => ({ ...prev, [field]: value }));
    setFlutterwaveFormDirty(true);
    // Clear error for this field when user types
    if (flutterwaveErrors[field]) {
      setFlutterwaveErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const saveFlutterwaveSettings = async () => {
    if (!validateFlutterwaveKeys()) {
      toast.error('Please fix the validation errors before saving');
      return;
    }

    setIsSavingFlutterwave(true);
    try {
      await Promise.all([
        updateSetting.mutateAsync({ key: 'flutterwave_public_key', value: flutterwaveForm.public_key }),
        updateSetting.mutateAsync({ key: 'flutterwave_secret_key', value: flutterwaveForm.secret_key }),
        updateSetting.mutateAsync({ key: 'flutterwave_encryption_key', value: flutterwaveForm.encryption_key }),
        updateSetting.mutateAsync({ key: 'flutterwave_webhook_secret', value: flutterwaveForm.webhook_secret }),
        updateSetting.mutateAsync({ key: 'flutterwave_currencies', value: flutterwaveForm.currencies }),
        updateSetting.mutateAsync({ key: 'flutterwave_default_currency', value: flutterwaveForm.default_currency }),
      ]);
      toast.success('Flutterwave settings saved successfully');
      setFlutterwaveFormDirty(false);
    } catch (error) {
      toast.error('Failed to save Flutterwave settings');
    } finally {
      setIsSavingFlutterwave(false);
    }
  };

  useEffect(() => {
    if (!settings || bachsFormDirty) return;
    setBachsForm({
      secret_key: settings.find(s => s.setting_key === 'bachs_secret_key')?.setting_value || '',
      webhook_secret: settings.find(s => s.setting_key === 'bachs_webhook_secret')?.setting_value || '',
    });
  }, [settings, bachsFormDirty]);

  const handleBachsFormChange = (field: 'secret_key' | 'webhook_secret', value: string) => {
    setBachsForm(prev => ({ ...prev, [field]: value }));
    setBachsFormDirty(true);
    if (bachsErrors[field]) setBachsErrors(prev => ({ ...prev, [field]: '' }));
  };

  const saveBachsSettings = async () => {
    const errors: Record<string, string> = {};
    if (
      bachsForm.secret_key &&
      !bachsForm.secret_key.includes('****') &&
      !/^sk_(live|sandbox)_/.test(bachsForm.secret_key)
    ) {
      errors.secret_key = 'Secret key should start with sk_live_ or sk_sandbox_';
    }
    setBachsErrors(errors);
    if (Object.keys(errors).length > 0) {
      toast.error('Please fix the Bachs key before saving');
      return;
    }

    const updates: Promise<unknown>[] = [];
    if (bachsForm.secret_key.trim()) {
      updates.push(updateSetting.mutateAsync({ key: 'bachs_secret_key', value: bachsForm.secret_key.trim() }));
    }
    if (bachsForm.webhook_secret.trim()) {
      updates.push(updateSetting.mutateAsync({ key: 'bachs_webhook_secret', value: bachsForm.webhook_secret.trim() }));
    }
    if (updates.length === 0) {
      toast.error('Enter a Bachs secret key or webhook signing secret');
      return;
    }

    setIsSavingBachs(true);
    try {
      await Promise.all(updates);
      toast.success('Bachs settings saved');
      setBachsFormDirty(false);
    } catch {
      toast.error('Failed to save Bachs settings');
    } finally {
      setIsSavingBachs(false);
    }
  };

  const testBachsConnection = async () => {
    setIsTestingBachs(true);
    setBachsConnectionStatus(null);
    try {
      const { data, error } = await supabase.functions.invoke('test-bachs-connection');
      if (error) throw error;
      setBachsConnectionStatus(data);
      if (data?.connected) toast.success('Bachs connection successful');
      else toast.error(data?.message || 'Bachs connection failed');
    } catch (err: any) {
      setBachsConnectionStatus({ connected: false, message: err.message || 'Connection test failed' });
      toast.error('Failed to test Bachs connection');
    } finally {
      setIsTestingBachs(false);
    }
  };

  const requestGatewaySwitch = (target: 'flutterwave' | 'bachs') => {
    const current = getSetting('active_card_gateway') === 'bachs' ? 'bachs' : 'flutterwave';
    if (target === current) return;
    if (target === 'bachs' && (!getSetting('bachs_secret_key') || !getSetting('bachs_webhook_secret'))) {
      toast.error('Save the Bachs secret key and webhook signing secret before switching');
      return;
    }
    setGatewaySwitchTarget(target);
  };

  const confirmGatewaySwitch = async () => {
    if (!gatewaySwitchTarget) return;
    setIsSwitchingGateway(true);
    try {
      if (gatewaySwitchTarget === 'flutterwave' && getSetting('flutterwave_enabled') !== 'true') {
        await updateSetting.mutateAsync({ key: 'flutterwave_enabled', value: 'true' });
      }
      await updateSetting.mutateAsync({ key: 'active_card_gateway', value: gatewaySwitchTarget });
    } catch {
      toast.error('Could not switch the payment gateway');
    } finally {
      setIsSwitchingGateway(false);
      setGatewaySwitchTarget(null);
    }
  };

  // Commission form state
  const [commissionForm, setCommissionForm] = useState({
    vote_commission_percentage: '',
    ticket_commission_percentage: '',
    campaign_commission_percentage: '',
    influencer_commission_percentage: '',
  });
  const [commissionFormDirty, setCommissionFormDirty] = useState(false);
  const [isSavingCommission, setIsSavingCommission] = useState(false);

  // Initialize Commission form when settings load
  useEffect(() => {
    if (settings) {
      setCommissionForm({
        vote_commission_percentage: settings.find(s => s.setting_key === 'vote_commission_percentage')?.setting_value || '',
        ticket_commission_percentage: settings.find(s => s.setting_key === 'ticket_commission_percentage')?.setting_value || '',
        campaign_commission_percentage: settings.find(s => s.setting_key === 'campaign_commission_percentage')?.setting_value || '',
        influencer_commission_percentage: settings.find(s => s.setting_key === 'influencer_commission_percentage')?.setting_value || '',
      });
      setCommissionFormDirty(false);
    }
  }, [settings]);

  const handleCommissionFormChange = (field: string, value: string) => {
    setCommissionForm(prev => ({ ...prev, [field]: value }));
    setCommissionFormDirty(true);
  };

  const saveCommissionSettings = async () => {
    setIsSavingCommission(true);
    try {
      await Promise.all([
        updateSetting.mutateAsync({ key: 'vote_commission_percentage', value: commissionForm.vote_commission_percentage }),
        updateSetting.mutateAsync({ key: 'ticket_commission_percentage', value: commissionForm.ticket_commission_percentage }),
        updateSetting.mutateAsync({ key: 'campaign_commission_percentage', value: commissionForm.campaign_commission_percentage }),
        updateSetting.mutateAsync({ key: 'influencer_commission_percentage', value: commissionForm.influencer_commission_percentage }),
      ]);
      toast.success('Commission settings saved successfully');
      setCommissionFormDirty(false);
    } catch (error) {
      toast.error('Failed to save commission settings');
    } finally {
      setIsSavingCommission(false);
    }
  };

  // Crypto form state
  const [cryptoForm, setCryptoForm] = useState({
    crypto_wallet_bsc_usdt: '',
    crypto_wallet_bsc_usdc: '',
    crypto_wallet_ethereum_usdt: '',
    crypto_wallet_ethereum_usdc: '',
    crypto_wallet_polygon_usdt: '',
    crypto_wallet_polygon_usdc: '',
    crypto_wallet_tron_usdt: '',
  });
  const [cryptoFormDirty, setCryptoFormDirty] = useState(false);
  const [isSavingCrypto, setIsSavingCrypto] = useState(false);
  const [cryptoErrors, setCryptoErrors] = useState<Record<string, string>>({});

  // Initialize Crypto form when settings load
  useEffect(() => {
    if (settings) {
      setCryptoForm({
        crypto_wallet_bsc_usdt: settings.find(s => s.setting_key === 'crypto_wallet_bsc_usdt')?.setting_value || '',
        crypto_wallet_bsc_usdc: settings.find(s => s.setting_key === 'crypto_wallet_bsc_usdc')?.setting_value || '',
        crypto_wallet_ethereum_usdt: settings.find(s => s.setting_key === 'crypto_wallet_ethereum_usdt')?.setting_value || '',
        crypto_wallet_ethereum_usdc: settings.find(s => s.setting_key === 'crypto_wallet_ethereum_usdc')?.setting_value || '',
        crypto_wallet_polygon_usdt: settings.find(s => s.setting_key === 'crypto_wallet_polygon_usdt')?.setting_value || '',
        crypto_wallet_polygon_usdc: settings.find(s => s.setting_key === 'crypto_wallet_polygon_usdc')?.setting_value || '',
        crypto_wallet_tron_usdt: settings.find(s => s.setting_key === 'crypto_wallet_tron_usdt')?.setting_value || '',
      });
      setCryptoFormDirty(false);
    }
  }, [settings]);

  const validateCryptoAddresses = (): boolean => {
    const errors: Record<string, string> = {};
    const ethAddressRegex = /^0x[a-fA-F0-9]{40}$/;
    const tronAddressRegex = /^T[a-zA-Z0-9]{33}$/;

    // Validate ETH-based addresses (BSC, Ethereum, Polygon)
    const ethFields = ['crypto_wallet_bsc_usdt', 'crypto_wallet_bsc_usdc', 'crypto_wallet_ethereum_usdt', 'crypto_wallet_ethereum_usdc', 'crypto_wallet_polygon_usdt', 'crypto_wallet_polygon_usdc'];
    ethFields.forEach(field => {
      const value = cryptoForm[field as keyof typeof cryptoForm];
      if (value && !ethAddressRegex.test(value)) {
        errors[field] = 'Invalid address format. Should start with 0x followed by 40 hex characters';
      }
    });

    // Validate Tron address
    if (cryptoForm.crypto_wallet_tron_usdt && !tronAddressRegex.test(cryptoForm.crypto_wallet_tron_usdt)) {
      errors.crypto_wallet_tron_usdt = 'Invalid Tron address format. Should start with T followed by 33 characters';
    }

    setCryptoErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCryptoFormChange = (field: string, value: string) => {
    setCryptoForm(prev => ({ ...prev, [field]: value }));
    setCryptoFormDirty(true);
    if (cryptoErrors[field]) {
      setCryptoErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const saveCryptoSettings = async () => {
    if (!validateCryptoAddresses()) {
      toast.error('Please fix the validation errors before saving');
      return;
    }

    setIsSavingCrypto(true);
    try {
      await Promise.all(
        Object.entries(cryptoForm).map(([key, value]) =>
          updateSetting.mutateAsync({ key, value })
        )
      );
      toast.success('Crypto wallet settings saved successfully');
      setCryptoFormDirty(false);
    } catch (error) {
      toast.error('Failed to save crypto settings');
    } finally {
      setIsSavingCrypto(false);
    }
  };

  // Track if any form has unsaved changes
  const hasUnsavedChanges = flutterwaveFormDirty || bachsFormDirty || commissionFormDirty || cryptoFormDirty;

  // Tab navigation with unsaved changes warning
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [currentTab, setCurrentTab] = useState('commission');

  const handleTabChange = (newTab: string) => {
    if (hasUnsavedChanges) {
      setPendingTab(newTab);
      setShowUnsavedDialog(true);
    } else {
      setCurrentTab(newTab);
    }
  };

  const confirmTabChange = () => {
    if (pendingTab) {
      setCurrentTab(pendingTab);
      // Reset all dirty states
      setFlutterwaveFormDirty(false);
      setCommissionFormDirty(false);
      setCryptoFormDirty(false);
    }
    setShowUnsavedDialog(false);
    setPendingTab(null);
  };

  // Date range state for transaction filter
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: subDays(new Date(), 30),
    to: new Date(),
  });

  // Transaction type filter
  const [transactionTypeFilter, setTransactionTypeFilter] = useState<string>('all');

  const getSetting = (key: string) => settings?.find(s => s.setting_key === key)?.setting_value || '';

  const handleUpdate = async (key: string, value: string) => {
    await updateSetting.mutateAsync({ key, value });
  };

  // Fetch transactions with date and type filter
  const { data: recentTransactions, isLoading: loadingTransactions, refetch: refetchTransactions } = useQuery({
    queryKey: ['admin-recent-transactions', dateRange.from, dateRange.to, transactionTypeFilter],
    queryFn: async () => {
      const types = transactionTypeFilter === 'all' 
        ? ['vote_purchase', 'ticket_purchase', 'deposit', 'refund', 'vote', 'ticket']
        : [transactionTypeFilter];

      let query = supabase
        .from('wallet_transactions')
        .select('*')
        .in('type', types)
        .eq('status', 'completed')
        .order('created_at', { ascending: false });

      if (dateRange.from) {
        query = query.gte('created_at', startOfDay(dateRange.from).toISOString());
      }
      if (dateRange.to) {
        query = query.lte('created_at', endOfDay(dateRange.to).toISOString());
      }

      const { data, error } = await query.limit(100);
      
      if (error) throw error;

      // Fetch user profiles separately for the transactions
      if (data && data.length > 0) {
        const userIds = [...new Set(data.map((tx: any) => tx.user_id).filter(Boolean))];
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        
        const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
        
        return data.map((tx: any) => ({
          ...tx,
          profile: profileMap.get(tx.user_id) || null
        }));
      }
      
      return data || [];
    },
  });

  // Per-currency transaction statistics (never mix currencies in one total)
  const transactionStats = React.useMemo(() => {
    if (!recentTransactions || recentTransactions.length === 0) {
      return {
        count: 0,
        byCurrency: {} as Record<string, number>,
        byTypeAndCurrency: {} as ReturnType<typeof aggregateTransactionsByTypeAndCurrency>['byTypeAndCurrency'],
      };
    }

    const aggregated = aggregateTransactionsByTypeAndCurrency(
      recentTransactions.map((tx: any) => ({
        amount: tx.amount,
        currency: tx.currency,
        type: tx.type,
      })),
    );

    return {
      count: aggregated.count,
      byCurrency: aggregated.byCurrency,
      byTypeAndCurrency: aggregated.byTypeAndCurrency,
    };
  }, [recentTransactions]);

  const testFlutterwaveConnection = async () => {
    setIsTestingConnection(true);
    setConnectionStatus(null);
    
    try {
      const { data, error } = await supabase.functions.invoke('test-flutterwave-connection');
      
      if (error) throw error;
      
      setConnectionStatus(data);
      
      if (data.connected) {
        toast.success('Flutterwave connection successful!');
      } else {
        toast.error(data.message || 'Connection failed');
      }
    } catch (err: any) {
      setConnectionStatus({ connected: false, message: err.message });
      toast.error('Failed to test connection');
    } finally {
      setIsTestingConnection(false);
    }
  };

  if (isLoading) {
    return <AdminLayout><div className="space-y-6"><Skeleton className="h-64 w-full" /></div></AdminLayout>;
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Platform Settings</h1>
          <p className="text-muted-foreground text-sm sm:text-base">Configure platform-wide settings</p>
        </div>

        {/* Unsaved Changes Dialog */}
        <AlertDialog open={showUnsavedDialog} onOpenChange={setShowUnsavedDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                Unsaved Changes
              </AlertDialogTitle>
              <AlertDialogDescription>
                You have unsaved changes in the current tab. If you leave now, your changes will be lost.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setPendingTab(null)}>Stay & Edit</AlertDialogCancel>
              <AlertDialogAction onClick={confirmTabChange} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                Discard Changes
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={gatewaySwitchTarget !== null} onOpenChange={(open) => { if (!open) setGatewaySwitchTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Switch card checkout to {gatewaySwitchTarget === 'bachs' ? 'Bachs' : 'Flutterwave'}?</AlertDialogTitle>
              <AlertDialogDescription>
                New votes, tickets, donations, form payments, and wallet funding will use {gatewaySwitchTarget === 'bachs' ? 'Bachs' : 'Flutterwave'}. Payments already started on the other gateway can still finish. Crypto payments are not affected.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSwitchingGateway}>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmGatewaySwitch} disabled={isSwitchingGateway}>
                {isSwitchingGateway ? 'Switching...' : 'Switch gateway'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Tabs value={currentTab} onValueChange={handleTabChange}>
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <TabsList className="inline-flex w-auto min-w-full sm:grid sm:w-full sm:grid-cols-4 lg:grid-cols-8 h-auto flex-wrap">
              <TabsTrigger value="commission" className="text-xs sm:text-sm whitespace-nowrap">
                Commission
                {commissionFormDirty && <span className="ml-1 h-2 w-2 rounded-full bg-amber-500" />}
              </TabsTrigger>
              <TabsTrigger value="payments" className="text-xs sm:text-sm whitespace-nowrap">
                Payments
                {(flutterwaveFormDirty || bachsFormDirty) && <span className="ml-1 h-2 w-2 rounded-full bg-amber-500" />}
              </TabsTrigger>
              <TabsTrigger value="crypto" className="text-xs sm:text-sm whitespace-nowrap">
                Crypto
                {cryptoFormDirty && <span className="ml-1 h-2 w-2 rounded-full bg-amber-500" />}
              </TabsTrigger>
              <TabsTrigger value="fraud-rules" className="text-xs sm:text-sm whitespace-nowrap">
                <Shield className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                <span className="hidden sm:inline">Fraud</span> Rules
              </TabsTrigger>
              <TabsTrigger value="roles" className="text-xs sm:text-sm whitespace-nowrap">
                <ShieldCheck className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                Roles
              </TabsTrigger>
              <TabsTrigger value="notifications" className="text-xs sm:text-sm whitespace-nowrap">Notify</TabsTrigger>
              <TabsTrigger value="security" className="text-xs sm:text-sm whitespace-nowrap">
                <Shield className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                Security
              </TabsTrigger>
              <TabsTrigger value="backups" className="text-xs sm:text-sm whitespace-nowrap">
                <Database className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                Backups
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="commission" className="space-y-6 mt-6">
            {/* Commission Settings */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Percent className="h-5 w-5" /> Commission Settings</CardTitle>
                <CardDescription>Configure platform commission rates</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label>Vote Commission (%)</Label>
                    <p className="text-xs text-muted-foreground mb-2">Commission on all vote purchases</p>
                    <Input 
                      type="number" 
                      value={commissionForm.vote_commission_percentage}
                      onChange={(e) => handleCommissionFormChange('vote_commission_percentage', e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Ticket Commission (%)</Label>
                    <p className="text-xs text-muted-foreground mb-2">Commission on all ticket sales</p>
                    <Input 
                      type="number" 
                      value={commissionForm.ticket_commission_percentage}
                      onChange={(e) => handleCommissionFormChange('ticket_commission_percentage', e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Campaign/Donation Commission (%)</Label>
                    <p className="text-xs text-muted-foreground mb-2">Commission on crowdfunding donations</p>
                    <Input 
                      type="number" 
                      value={commissionForm.campaign_commission_percentage}
                      onChange={(e) => handleCommissionFormChange('campaign_commission_percentage', e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Default Influencer Commission (%)</Label>
                    <p className="text-xs text-muted-foreground mb-2">Default commission for influencer referrals</p>
                    <Input 
                      type="number" 
                      value={commissionForm.influencer_commission_percentage}
                      onChange={(e) => handleCommissionFormChange('influencer_commission_percentage', e.target.value)}
                    />
                  </div>
                </div>

                {/* Save Button */}
                <div className="flex items-center gap-3 pt-4 border-t">
                  <Button 
                    onClick={saveCommissionSettings}
                    disabled={!commissionFormDirty || isSavingCommission}
                  >
                    {isSavingCommission ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Save Commission Settings</>
                    )}
                  </Button>
                  {commissionFormDirty && (
                    <span className="text-sm text-muted-foreground">You have unsaved changes</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payments" className="space-y-6 mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" /> Card checkout gateway</CardTitle>
                <CardDescription>
                  Votes, tickets, donations, form payments, and wallet funding use the gateway selected here. Switch to Bachs when Flutterwave is down, then switch back when it recovers. Crypto stays on its own setting.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                <button
                  type="button"
                  onClick={() => requestGatewaySwitch('flutterwave')}
                  className={cn(
                    "text-left p-4 border rounded-lg transition-colors hover:bg-muted/50",
                    getSetting('active_card_gateway') !== 'bachs' && "border-primary ring-1 ring-primary"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">Flutterwave</p>
                    {getSetting('active_card_gateway') !== 'bachs' && <Badge>Active</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">Primary card processor</p>
                </button>
                <button
                  type="button"
                  onClick={() => requestGatewaySwitch('bachs')}
                  className={cn(
                    "text-left p-4 border rounded-lg transition-colors hover:bg-muted/50",
                    getSetting('active_card_gateway') === 'bachs' && "border-primary ring-1 ring-primary"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">Bachs</p>
                    {getSetting('active_card_gateway') === 'bachs' && <Badge>Active</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    Fallback processor from <a href="https://bachs.io/" target="_blank" rel="noreferrer" className="underline" onClick={(e) => e.stopPropagation()}>bachs.io</a>
                  </p>
                </button>
              </CardContent>
            </Card>

            {/* Payment Settings */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" /> Payment Settings</CardTitle>
                <CardDescription>Configure payment integrations</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Flutterwave</p>
                    <p className="text-sm text-muted-foreground">Enable Flutterwave payment gateway</p>
                  </div>
                  <Switch checked={getSetting('flutterwave_enabled') === 'true'} onCheckedChange={(checked) => handleUpdate('flutterwave_enabled', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Cryptocurrency Payments</p>
                    <p className="text-sm text-muted-foreground">
                      Enable Pay with Crypto on Polygon (USDT & USDC wallets). Minimum 5 USDT/USDC per payment.
                    </p>
                  </div>
                  <Switch checked={getSetting('crypto_payment_enabled') === 'true'} onCheckedChange={(checked) => handleUpdate('crypto_payment_enabled', String(checked))} />
                </div>
                <div>
                  <Label>Minimum Payout Amount (NGN)</Label>
                  <Input type="number" defaultValue={getSetting('minimum_payout_amount')} onBlur={(e) => handleUpdate('minimum_payout_amount', e.target.value)} className="mt-2" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Bachs configuration</CardTitle>
                <CardDescription>
                  Used only when Bachs is the active card gateway. Platform card fees below are included in the amount sent to Bachs. Bachs minimums apply (NGN 100, USD 1).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-4">
                  <div>
                    <Label>Secret key</Label>
                    <Input
                      type="password"
                      placeholder="sk_live_... or sk_sandbox_..."
                      value={bachsForm.secret_key}
                      onChange={(e) => handleBachsFormChange('secret_key', e.target.value)}
                      className={cn("mt-2 font-mono text-sm", bachsErrors.secret_key && "border-destructive")}
                    />
                    {bachsErrors.secret_key ? (
                      <p className="text-xs text-destructive mt-1">{bachsErrors.secret_key}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-1">
                        From the Bachs developer portal. A sk_sandbox_ key uses the sandbox. A sk_live_ key takes real payments.
                      </p>
                    )}
                  </div>
                  <div>
                    <Label>Webhook signing secret</Label>
                    <Input
                      type="password"
                      placeholder="Endpoint signing secret"
                      value={bachsForm.webhook_secret}
                      onChange={(e) => handleBachsFormChange('webhook_secret', e.target.value)}
                      className="mt-2 font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground mt-1">From the webhook endpoint page. This is not the API key.</p>
                  </div>
                </div>

                <div>
                  <Label>Webhook URL</Label>
                  <Input
                    readOnly
                    value="https://tirqmqzgksclsjxfiham.supabase.co/functions/v1/bachs-webhook"
                    className="mt-2 font-mono text-sm bg-muted cursor-pointer"
                    onClick={() => {
                      navigator.clipboard.writeText("https://tirqmqzgksclsjxfiham.supabase.co/functions/v1/bachs-webhook");
                      toast.success("Webhook URL copied");
                    }}
                  />
                  <p className="text-xs text-muted-foreground mt-1">Add this URL in the Bachs developer portal under Webhooks.</p>
                </div>

                <div className="flex items-center gap-3">
                  <Button onClick={saveBachsSettings} disabled={!bachsFormDirty || isSavingBachs}>
                    {isSavingBachs ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Save Bachs settings</>
                    )}
                  </Button>
                  {bachsFormDirty && <span className="text-sm text-muted-foreground">You have unsaved changes</span>}
                </div>

                <div className="p-4 bg-muted rounded-lg">
                  <p className="text-sm font-medium">Setup</p>
                  <ol className="text-xs text-muted-foreground mt-2 space-y-1 list-decimal list-inside">
                    <li>Create a Bachs account at bachs.io and open the developer portal.</li>
                    <li>Copy the secret API key into the field above and save.</li>
                    <li>Add the webhook URL and paste that endpoint’s signing secret, then save again.</li>
                    <li>Test the connection, then select Bachs as the active card gateway.</li>
                  </ol>
                  <p className="text-xs text-muted-foreground mt-2">
                    Checkout and webhook details are in the <a href="https://docs.bachs.io/guides/checkout/checkout-sessions" target="_blank" rel="noreferrer" className="underline">Bachs checkout guide</a>.
                  </p>
                </div>

                <div className="p-4 border rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">Connection status</p>
                      <p className="text-sm text-muted-foreground">Tests the saved secret key, not unsaved text in the form</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={testBachsConnection} disabled={isTestingBachs}>
                      {isTestingBachs ? (
                        <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Testing...</>
                      ) : (
                        <><RefreshCw className="h-4 w-4 mr-2" /> Test connection</>
                      )}
                    </Button>
                  </div>
                  {bachsConnectionStatus && (
                    <div className={`p-3 rounded-lg flex items-start gap-3 ${
                      bachsConnectionStatus.connected ? 'bg-green-500/10 border border-green-500/20' : 'bg-destructive/10 border border-destructive/20'
                    }`}>
                      {bachsConnectionStatus.connected ? (
                        <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                      ) : (
                        <XCircle className="h-5 w-5 text-destructive mt-0.5" />
                      )}
                      <div>
                        <p className={`text-sm font-medium ${bachsConnectionStatus.connected ? 'text-green-600' : 'text-destructive'}`}>
                          {bachsConnectionStatus.connected ? 'Connected' : 'Connection failed'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">{bachsConnectionStatus.message}</p>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Flutterwave Configuration */}
            <Card>
              <CardHeader>
                <CardTitle>Flutterwave Configuration</CardTitle>
                <CardDescription>Configure Flutterwave payment gateway settings</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Test Mode</p>
                    <p className="text-sm text-muted-foreground">Use Flutterwave sandbox for testing</p>
                  </div>
                  <Switch 
                    checked={getSetting('flutterwave_test_mode') === 'true'} 
                    onCheckedChange={(checked) => handleUpdate('flutterwave_test_mode', String(checked))} 
                  />
                </div>

                <div className="grid gap-4">
                  <div>
                    <Label>Public Key</Label>
                    <Input 
                      type="password"
                      placeholder="FLWPUBK-xxxxxxxxxxxx-X" 
                      value={flutterwaveForm.public_key}
                      onChange={(e) => handleFlutterwaveFormChange('public_key', e.target.value)}
                      className={cn("mt-2 font-mono text-sm", flutterwaveErrors.public_key && "border-destructive")}
                    />
                    {flutterwaveErrors.public_key ? (
                      <p className="text-xs text-destructive mt-1">{flutterwaveErrors.public_key}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-1">Your Flutterwave public key</p>
                    )}
                  </div>
                  <div>
                    <Label>Secret Key</Label>
                    <Input 
                      type="password"
                      placeholder="FLWSECK-xxxxxxxxxxxx-X" 
                      value={flutterwaveForm.secret_key}
                      onChange={(e) => handleFlutterwaveFormChange('secret_key', e.target.value)}
                      className={cn("mt-2 font-mono text-sm", flutterwaveErrors.secret_key && "border-destructive")}
                    />
                    {flutterwaveErrors.secret_key ? (
                      <p className="text-xs text-destructive mt-1">{flutterwaveErrors.secret_key}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-1">Your Flutterwave secret key (keep this secure)</p>
                    )}
                  </div>
                  <div>
                    <Label>Encryption Key</Label>
                    <Input 
                      type="password"
                      placeholder="Your encryption key" 
                      value={flutterwaveForm.encryption_key}
                      onChange={(e) => handleFlutterwaveFormChange('encryption_key', e.target.value)}
                      className="mt-2 font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground mt-1">Used for encrypting payment data</p>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label>Webhook URL</Label>
                    <Input 
                      readOnly
                      value={`https://tirqmqzgksclsjxfiham.supabase.co/functions/v1/flutterwave-webhook`}
                      className="mt-2 font-mono text-sm bg-muted cursor-pointer"
                      onClick={() => {
                        navigator.clipboard.writeText(`https://tirqmqzgksclsjxfiham.supabase.co/functions/v1/flutterwave-webhook`);
                        toast.success('Webhook URL copied to clipboard');
                      }}
                    />
                    <p className="text-xs text-muted-foreground mt-1">Add this URL in your Flutterwave dashboard</p>
                  </div>
                  <div>
                    <Label>Webhook Secret Hash</Label>
                    <Input 
                      type="password"
                      placeholder="Your webhook secret hash" 
                      value={flutterwaveForm.webhook_secret}
                      onChange={(e) => handleFlutterwaveFormChange('webhook_secret', e.target.value)}
                      className="mt-2 font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground mt-1">For verifying webhook authenticity</p>
                  </div>
                </div>

                <div>
                  <Label>Currency reference (optional)</Label>
                  <Input 
                    placeholder="NGN, USD, EUR, GBP, GHS, KES" 
                    value={flutterwaveForm.currencies}
                    onChange={(e) => handleFlutterwaveFormChange('currencies', e.target.value)}
                    className="mt-2"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    For your records only. Checkout accepts any currency enabled on your Flutterwave account; we do not block payments by this list.
                  </p>
                </div>

                <div>
                  <Label>Default Currency</Label>
                  <Input 
                    placeholder="NGN" 
                    value={flutterwaveForm.default_currency}
                    onChange={(e) => handleFlutterwaveFormChange('default_currency', e.target.value)}
                    className="mt-2"
                  />
                </div>

                {/* Save Button */}
                <div className="flex items-center gap-3 pt-2">
                  <Button 
                    onClick={saveFlutterwaveSettings}
                    disabled={!flutterwaveFormDirty || isSavingFlutterwave}
                  >
                    {isSavingFlutterwave ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Save Configuration</>
                    )}
                  </Button>
                  {flutterwaveFormDirty && (
                    <span className="text-sm text-muted-foreground">You have unsaved changes</span>
                  )}
                </div>

                <div className="p-4 bg-muted rounded-lg">
                  <p className="text-sm font-medium">Setup Instructions</p>
                  <ol className="text-xs text-muted-foreground mt-2 space-y-1 list-decimal list-inside">
                    <li>Log in to your Flutterwave dashboard</li>
                    <li>Go to Settings → API Keys to get your keys</li>
                    <li>Copy the Webhook URL above and add it in Settings → Webhooks</li>
                    <li>Set a secret hash for webhook verification</li>
                  </ol>
                </div>

                {/* Connection Status Indicator */}
                <div className="p-4 border rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">Connection Status</p>
                      <p className="text-sm text-muted-foreground">Test your Flutterwave API credentials</p>
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={testFlutterwaveConnection}
                      disabled={isTestingConnection}
                    >
                      {isTestingConnection ? (
                        <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Testing...</>
                      ) : (
                        <><RefreshCw className="h-4 w-4 mr-2" /> Test Connection</>
                      )}
                    </Button>
                  </div>
                  
                  {connectionStatus && (
                    <div className={`p-3 rounded-lg flex items-start gap-3 ${
                      connectionStatus.connected ? 'bg-green-500/10 border border-green-500/20' : 'bg-destructive/10 border border-destructive/20'
                    }`}>
                      {connectionStatus.connected ? (
                        <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                      ) : (
                        <XCircle className="h-5 w-5 text-destructive mt-0.5" />
                      )}
                      <div className="flex-1">
                        <p className={`text-sm font-medium ${connectionStatus.connected ? 'text-green-600' : 'text-destructive'}`}>
                          {connectionStatus.connected ? 'Connected Successfully' : 'Connection Failed'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">{connectionStatus.message}</p>
                        {connectionStatus.connected && connectionStatus.balance && (
                          <div className="mt-2 p-2 bg-background rounded text-xs">
                            <p>Account Balance: <span className="font-mono font-medium">{connectionStatus.balance.currency} {connectionStatus.balance.available_balance?.toLocaleString()}</span></p>
                            {connectionStatus.test_mode && (
                              <Badge variant="secondary" className="mt-1">Test Mode</Badge>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Payment Fees Configuration */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Receipt className="h-5 w-5" /> Payment Fees & Surcharges</CardTitle>
                <CardDescription>Configure fees applied to different payment methods</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="p-4 border rounded-lg space-y-4">
                    <h4 className="font-medium">Flutterwave Fees</h4>
                    <div>
                      <Label>Transaction Fee (%)</Label>
                      <Input 
                        type="number" 
                        step="0.1"
                        placeholder="1.4" 
                        defaultValue={getSetting('flutterwave_fee_percentage') || '0'} 
                        onBlur={(e) => handleUpdate('flutterwave_fee_percentage', e.target.value)} 
                        className="mt-2" 
                      />
                      <p className="text-xs text-muted-foreground mt-1">Percentage fee per transaction</p>
                    </div>
                    <div>
                      <Label>Fixed Fee (NGN)</Label>
                      <Input 
                        type="number" 
                        placeholder="100" 
                        defaultValue={getSetting('flutterwave_fee_fixed') || '0'} 
                        onBlur={(e) => handleUpdate('flutterwave_fee_fixed', e.target.value)} 
                        className="mt-2" 
                      />
                      <p className="text-xs text-muted-foreground mt-1">Fixed fee per transaction</p>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Pass Fee to Customer</p>
                        <p className="text-xs text-muted-foreground">Customer pays the transaction fee</p>
                      </div>
                      <Switch 
                        checked={getSetting('flutterwave_fee_pass_to_customer') === 'true'} 
                        onCheckedChange={(checked) => handleUpdate('flutterwave_fee_pass_to_customer', String(checked))} 
                      />
                    </div>
                  </div>

                  <div className="p-4 border rounded-lg space-y-4">
                    <h4 className="font-medium">Crypto Fees</h4>
                    <div>
                      <Label>Transaction Fee (%)</Label>
                      <Input 
                        type="number" 
                        step="0.1"
                        placeholder="0.5" 
                        defaultValue={getSetting('crypto_fee_percentage') || '0'} 
                        onBlur={(e) => handleUpdate('crypto_fee_percentage', e.target.value)} 
                        className="mt-2" 
                      />
                      <p className="text-xs text-muted-foreground mt-1">Percentage fee per crypto transaction</p>
                    </div>
                    <div>
                      <Label>Network Fee Surcharge (USD)</Label>
                      <Input 
                        type="number" 
                        step="0.01"
                        placeholder="2.00" 
                        defaultValue={getSetting('crypto_network_surcharge') || '0'} 
                        onBlur={(e) => handleUpdate('crypto_network_surcharge', e.target.value)} 
                        className="mt-2" 
                      />
                      <p className="text-xs text-muted-foreground mt-1">Additional fee to cover network costs</p>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Pass Fee to Customer</p>
                        <p className="text-xs text-muted-foreground">Customer pays the transaction fee</p>
                      </div>
                      <Switch 
                        checked={getSetting('crypto_fee_pass_to_customer') === 'true'} 
                        onCheckedChange={(checked) => handleUpdate('crypto_fee_pass_to_customer', String(checked))} 
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 border rounded-lg space-y-4">
                  <h4 className="font-medium">Convenience Fee</h4>
                  <p className="text-sm text-muted-foreground">Add an optional convenience fee to all transactions</p>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <Label>Fee Type</Label>
                      <select 
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-2"
                        defaultValue={getSetting('convenience_fee_type') || 'none'}
                        onChange={(e) => handleUpdate('convenience_fee_type', e.target.value)}
                      >
                        <option value="none">None</option>
                        <option value="percentage">Percentage</option>
                        <option value="fixed">Fixed Amount</option>
                      </select>
                    </div>
                    <div>
                      <Label>Fee Value</Label>
                      <Input 
                        type="number" 
                        step="0.01"
                        placeholder="0" 
                        defaultValue={getSetting('convenience_fee_value') || '0'} 
                        onBlur={(e) => handleUpdate('convenience_fee_value', e.target.value)} 
                        className="mt-2" 
                      />
                    </div>
                    <div>
                      <Label>Fee Cap (Max Amount)</Label>
                      <Input 
                        type="number" 
                        placeholder="5000" 
                        defaultValue={getSetting('convenience_fee_cap') || ''} 
                        onBlur={(e) => handleUpdate('convenience_fee_cap', e.target.value)} 
                        className="mt-2" 
                      />
                      <p className="text-xs text-muted-foreground mt-1">Leave empty for no cap</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Recent Transaction Logs */}
            <Card>
              <CardHeader>
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" /> Transaction Logs</CardTitle>
                      <CardDescription>Payment transactions filtered by date range</CardDescription>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => {
                          if (!recentTransactions || recentTransactions.length === 0) {
                            toast.error('No transactions to export');
                            return;
                          }
                          const exportData = recentTransactions.map((tx: any) => ({
                            date: formatDateForExport(tx.created_at),
                            user_name: tx.profile?.full_name || 'Unknown',
                            user_email: tx.profile?.email || '',
                            type: tx.type.replace('_', ' '),
                            amount: formatCurrencyForExport(tx.amount),
                            currency: tx.currency || 'NGN',
                            status: tx.status,
                            reference: tx.reference_id || '',
                            description: tx.description || '',
                          }));
                          exportToCsv(exportData, `transactions-export-${format(new Date(), 'yyyy-MM-dd')}`, [
                            { key: 'date', label: 'Date' },
                            { key: 'user_name', label: 'User Name' },
                            { key: 'user_email', label: 'Email' },
                            { key: 'type', label: 'Type' },
                            { key: 'amount', label: 'Amount' },
                            { key: 'currency', label: 'Currency' },
                            { key: 'status', label: 'Status' },
                            { key: 'reference', label: 'Reference' },
                            { key: 'description', label: 'Description' },
                          ]);
                          toast.success('Transactions exported to CSV');
                        }}
                      >
                        <Download className="h-4 w-4 mr-2" /> Export CSV
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => refetchTransactions()}>
                        <RefreshCw className="h-4 w-4 mr-2" /> Refresh
                      </Button>
                    </div>
                  </div>

                  {/* Filters Row */}
                  <div className="flex flex-wrap items-center gap-3 p-3 bg-muted/50 rounded-lg">
                    <span className="text-sm font-medium">Filters:</span>
                    
                    {/* Type Filter */}
                    <Select value={transactionTypeFilter} onValueChange={setTransactionTypeFilter}>
                      <SelectTrigger className="w-[160px] h-9">
                        <SelectValue placeholder="All Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="vote_purchase">Vote Purchases</SelectItem>
                        <SelectItem value="ticket_purchase">Ticket Purchases</SelectItem>
                        <SelectItem value="deposit">Deposits</SelectItem>
                        <SelectItem value="refund">Refunds</SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Date Range */}
                    <div className="flex items-center gap-2">
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            className={cn(
                              "w-[130px] justify-start text-left font-normal",
                              !dateRange.from && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {dateRange.from ? format(dateRange.from, "MMM d, yy") : "From"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={dateRange.from}
                            onSelect={(date) => setDateRange(prev => ({ ...prev, from: date }))}
                            initialFocus
                            className={cn("p-3 pointer-events-auto")}
                          />
                        </PopoverContent>
                      </Popover>
                      <span className="text-muted-foreground">-</span>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            className={cn(
                              "w-[130px] justify-start text-left font-normal",
                              !dateRange.to && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {dateRange.to ? format(dateRange.to, "MMM d, yy") : "To"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={dateRange.to}
                            onSelect={(date) => setDateRange(prev => ({ ...prev, to: date }))}
                            initialFocus
                            className={cn("p-3 pointer-events-auto")}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                    
                    {/* Quick Date Buttons */}
                    <div className="flex gap-1">
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setDateRange({ from: subDays(new Date(), 7), to: new Date() })}
                      >
                        7d
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setDateRange({ from: subDays(new Date(), 30), to: new Date() })}
                      >
                        30d
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setDateRange({ from: subDays(new Date(), 90), to: new Date() })}
                      >
                        90d
                      </Button>
                    </div>
                  </div>

                  {/* Summary Statistics */}
                  {!loadingTransactions && recentTransactions && recentTransactions.length > 0 && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="p-3 bg-primary/5 rounded-lg border">
                        <div className="flex items-center gap-2 text-primary">
                          <DollarSign className="h-4 w-4" />
                          <span className="text-xs font-medium">Total by currency</span>
                        </div>
                        <div className="mt-2">
                          <AdminCurrencyAmountsSummary
                            amountsByCurrency={transactionStats.byCurrency}
                            size="md"
                          />
                        </div>
                      </div>
                      <div className="p-3 bg-muted/50 rounded-lg border">
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <TrendingUp className="h-4 w-4" />
                          <span className="text-xs font-medium">Transactions</span>
                        </div>
                        <p className="text-lg font-bold mt-1">{transactionStats.count}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Completed in range</p>
                      </div>
                      <div className="p-3 bg-muted/50 rounded-lg border">
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <ShoppingCart className="h-4 w-4" />
                          <span className="text-xs font-medium">Votes</span>
                        </div>
                        <p className="text-lg font-bold mt-1">
                          {Object.entries(transactionStats.byTypeAndCurrency['vote_purchase'] || {}).map(
                            ([code, data]) => (
                              <span key={code} className="block text-xs font-normal text-muted-foreground">
                                {code}: {data.count} (
                                <CurrencyDisplay amount={data.amount} currency={code} size="sm" showConversion={false} />
                                )
                              </span>
                            ),
                          )}
                          {Object.keys(transactionStats.byTypeAndCurrency['vote_purchase'] || {}).length === 0 && (
                            <span className="text-xs font-normal text-muted-foreground">0</span>
                          )}
                        </p>
                      </div>
                      <div className="p-3 bg-muted/50 rounded-lg border">
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Ticket className="h-4 w-4" />
                          <span className="text-xs font-medium">Tickets</span>
                        </div>
                        <p className="text-lg font-bold mt-1">
                          {Object.entries(transactionStats.byTypeAndCurrency['ticket_purchase'] || {}).map(
                            ([code, data]) => (
                              <span key={code} className="block text-xs font-normal text-muted-foreground">
                                {code}: {data.count} (
                                <CurrencyDisplay amount={data.amount} currency={code} size="sm" showConversion={false} />
                                )
                              </span>
                            ),
                          )}
                          {Object.keys(transactionStats.byTypeAndCurrency['ticket_purchase'] || {}).length === 0 && (
                            <span className="text-xs font-normal text-muted-foreground">0</span>
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {loadingTransactions ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-12 w-full" />
                    ))}
                  </div>
                ) : recentTransactions && recentTransactions.length > 0 ? (
                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>User</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Amount</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Reference</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recentTransactions.map((tx: any) => (
                          <TableRow key={tx.id}>
                            <TableCell className="text-sm">
                              {format(new Date(tx.created_at), 'MMM d, HH:mm')}
                            </TableCell>
                            <TableCell>
                              <div>
                                <p className="text-sm font-medium">{tx.profile?.full_name || 'Unknown'}</p>
                                <p className="text-xs text-muted-foreground">{tx.profile?.email}</p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {tx.type.replace('_', ' ')}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-[10px] mr-1.5">
                                {(tx.currency || 'NGN').toUpperCase()}
                              </Badge>
                              <CurrencyDisplay
                                amount={tx.amount}
                                currency={tx.currency || 'NGN'}
                                size="sm"
                                showConversion={false}
                              />
                            </TableCell>
                            <TableCell>
                              <Badge variant={
                                tx.status === 'completed' ? 'default' :
                                tx.status === 'pending' ? 'secondary' :
                                'destructive'
                              }>
                                {tx.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs text-muted-foreground">
                              {tx.reference_id?.slice(0, 15)}...
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <CreditCard className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>No transactions found</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="crypto" className="space-y-6 mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Bitcoin className="h-5 w-5" /> Cryptocurrency Wallet Addresses</CardTitle>
                <CardDescription>
                  Customer crypto payments use <strong>Polygon only</strong> with USDT or USDC wallets.
                  Minimum funding amount is <strong>5 USDT</strong> or <strong>5 USDC</strong> for votes, tickets, crowdfunding, and smart forms.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-4">
                  <div className="flex items-center gap-2">
                    <h4 className="font-medium">Polygon (Active Network)</h4>
                    <Badge>Customer payments</Badge>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label>USDT Wallet</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_polygon_usdt}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_polygon_usdt', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_polygon_usdt && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_polygon_usdt && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_polygon_usdt}</p>
                      )}
                    </div>
                    <div>
                      <Label>USDC Wallet</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_polygon_usdc}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_polygon_usdc', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_polygon_usdc && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_polygon_usdc && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_polygon_usdc}</p>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-muted-foreground">
                  Other network wallets below are stored for reference but are not used for customer checkout.
                </p>

                <div className="space-y-4 opacity-60">
                  <h4 className="font-medium">BNB Smart Chain (BSC) — not active</h4>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label>USDT Wallet (BEP20)</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_bsc_usdt}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_bsc_usdt', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_bsc_usdt && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_bsc_usdt && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_bsc_usdt}</p>
                      )}
                    </div>
                    <div>
                      <Label>USDC Wallet (BEP20)</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_bsc_usdc}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_bsc_usdc', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_bsc_usdc && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_bsc_usdc && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_bsc_usdc}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-4 opacity-60">
                  <h4 className="font-medium">Ethereum — not active</h4>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label>USDT Wallet (ERC20)</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_ethereum_usdt}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_ethereum_usdt', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_ethereum_usdt && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_ethereum_usdt && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_ethereum_usdt}</p>
                      )}
                    </div>
                    <div>
                      <Label>USDC Wallet (ERC20)</Label>
                      <Input 
                        placeholder="0x..." 
                        value={cryptoForm.crypto_wallet_ethereum_usdc}
                        onChange={(e) => handleCryptoFormChange('crypto_wallet_ethereum_usdc', e.target.value)}
                        className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_ethereum_usdc && "border-destructive")}
                      />
                      {cryptoErrors.crypto_wallet_ethereum_usdc && (
                        <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_ethereum_usdc}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-4 opacity-60">
                  <h4 className="font-medium">Tron (TRC20) — not active</h4>
                  <div>
                    <Label>USDT Wallet (TRC20)</Label>
                    <Input 
                      placeholder="T..." 
                      value={cryptoForm.crypto_wallet_tron_usdt}
                      onChange={(e) => handleCryptoFormChange('crypto_wallet_tron_usdt', e.target.value)}
                      className={cn("mt-2 font-mono text-sm", cryptoErrors.crypto_wallet_tron_usdt && "border-destructive")}
                    />
                    {cryptoErrors.crypto_wallet_tron_usdt && (
                      <p className="text-xs text-destructive mt-1">{cryptoErrors.crypto_wallet_tron_usdt}</p>
                    )}
                  </div>
                </div>

                {/* Save Button */}
                <div className="flex items-center gap-3 pt-4 border-t">
                  <Button 
                    onClick={saveCryptoSettings}
                    disabled={!cryptoFormDirty || isSavingCrypto}
                  >
                    {isSavingCrypto ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Save Wallet Addresses</>
                    )}
                  </Button>
                  {cryptoFormDirty && (
                    <span className="text-sm text-muted-foreground">You have unsaved changes</span>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Crypto Payment Verification</CardTitle>
                <CardDescription>Settings for manual payment verification</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 bg-muted rounded-lg">
                  <p className="text-sm">
                    Polygon USDT/USDC payments are auto-verified on-chain when users submit a transaction hash.
                    Failed verifications are sent to Fraud Alerts for manual review.
                  </p>
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Auto-notify on pending verification</p>
                    <p className="text-sm text-muted-foreground">Send email to admins when crypto payment needs verification</p>
                  </div>
                  <Switch checked={getSetting('crypto_notify_admins') === 'true'} onCheckedChange={(checked) => handleUpdate('crypto_notify_admins', String(checked))} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-6 mt-6">
            {/* Email Notification Settings */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5" /> Email Notifications</CardTitle>
                <CardDescription>Configure admin email notifications</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Fraud Alerts</p>
                    <p className="text-sm text-muted-foreground">Notify admins when fraud is detected</p>
                  </div>
                  <Switch checked={getSetting('notify_fraud_alerts') === 'true'} onCheckedChange={(checked) => handleUpdate('notify_fraud_alerts', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Payout Requests</p>
                    <p className="text-sm text-muted-foreground">Notify when organizations request payouts</p>
                  </div>
                  <Switch checked={getSetting('notify_payout_requests') === 'true'} onCheckedChange={(checked) => handleUpdate('notify_payout_requests', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Poll / Quick Vote</p>
                    <p className="text-sm text-muted-foreground">Notify when a poll is created or submitted for approval</p>
                  </div>
                  <Switch checked={getSetting('notify_poll_requests') === 'true'} onCheckedChange={(checked) => handleUpdate('notify_poll_requests', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">New Organizations</p>
                    <p className="text-sm text-muted-foreground">Notify when new organizations register</p>
                  </div>
                  <Switch checked={getSetting('notify_new_organizations') === 'true'} onCheckedChange={(checked) => handleUpdate('notify_new_organizations', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Content Moderation</p>
                    <p className="text-sm text-muted-foreground">Notify when content needs review</p>
                  </div>
                  <Switch checked={getSetting('notify_content_moderation') === 'true'} onCheckedChange={(checked) => handleUpdate('notify_content_moderation', String(checked))} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Email Integration</CardTitle>
                <CardDescription>Email service configuration</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="p-4 bg-muted rounded-lg">
                  <p className="text-sm">Email notifications are sent via ZeptoMail to all admin accounts.</p>
                  <p className="text-xs text-muted-foreground mt-2">Configured secret: RESEND_API_KEY</p>
                  <div className="mt-4 flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-green-500"></div>
                    <span className="text-sm text-green-600">Connected</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="space-y-6 mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Admin Security Settings
                </CardTitle>
                <CardDescription>Configure security settings for admin accounts</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Require 2FA for all Admins</p>
                    <p className="text-sm text-muted-foreground">Force all admin accounts to enable two-factor authentication</p>
                  </div>
                  <Switch checked={getSetting('require_admin_2fa') === 'true'} onCheckedChange={(checked) => handleUpdate('require_admin_2fa', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Require 2FA for Organizations</p>
                    <p className="text-sm text-muted-foreground">Force all organization accounts to enable two-factor authentication</p>
                  </div>
                  <Switch checked={getSetting('require_org_2fa') === 'true'} onCheckedChange={(checked) => handleUpdate('require_org_2fa', String(checked))} />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">Session Timeout (minutes)</p>
                    <p className="text-sm text-muted-foreground">Auto-logout inactive admin sessions</p>
                  </div>
                  <Select 
                    value={getSetting('admin_session_timeout') || '60'} 
                    onValueChange={(value) => handleUpdate('admin_session_timeout', value)}
                  >
                    <SelectTrigger className="w-[120px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 min</SelectItem>
                      <SelectItem value="30">30 min</SelectItem>
                      <SelectItem value="60">1 hour</SelectItem>
                      <SelectItem value="120">2 hours</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="backups" className="space-y-6 mt-6">
            <DatabaseBackupManager />
          </TabsContent>

          <TabsContent value="fraud-rules" className="space-y-6 mt-6">
            <FraudRulesManager />
          </TabsContent>

          <TabsContent value="roles" className="space-y-6 mt-6">
            <AdminRoleManager />
          </TabsContent>
        </Tabs>
      </div>
    </AdminLayout>
  );
};

export default AdminSettings;