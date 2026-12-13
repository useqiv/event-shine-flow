import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import OrganizationLayout from '@/components/layout/OrganizationLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useOrganizationEvents, useDuplicateEvent, useDeleteEvent } from '@/hooks/useOrganization';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Calendar, PlusCircle, MapPin, Eye, Settings, Copy, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import MultiCurrencyRevenueSummary from '@/components/org/MultiCurrencyRevenueSummary';
import { useEventsRevenueByCurrency } from '@/hooks/useEventRevenueByCurrency';
import { fetchPlatformCommissionSettings } from '@/lib/platformCommission';

const ManageEvents = () => {
  const { data: events, isLoading } = useOrganizationEvents();
  const duplicateEvent = useDuplicateEvent();
  const deleteEvent = useDeleteEvent();
  const { user } = useAuth();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [eventToDelete, setEventToDelete] = useState<any>(null);
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [eventToCopy, setEventToCopy] = useState<any>(null);

  const eventIds = events?.map((e: { id: string }) => e.id) || [];
  const { data: eventRevenues } = useEventsRevenueByCurrency(eventIds);

  // Fetch commission settings
  const { data: commissionSettings } = useQuery({
    queryKey: ['platform-commission-settings'],
    queryFn: fetchPlatformCommissionSettings,
  });

  // Fetch organization-specific commission rates
  const { data: orgApproval } = useQuery({
    queryKey: ['org-approval-commission'],
    queryFn: async () => {
      if (!user) return null;

      const { data, error } = await supabase
        .from('organization_approvals')
        .select('vote_commission_rate, ticket_commission_rate, special_commission_rate')
        .eq('organization_id', user.id)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const platformTicketCommission = commissionSettings?.ticket_commission_percentage || commissionSettings?.platform_commission_percentage || 10;
  const ticketCommission = orgApproval?.ticket_commission_rate ?? orgApproval?.special_commission_rate ?? platformTicketCommission;

  return (
    <OrganizationLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">Manage Events</h1>
            <p className="text-sm text-muted-foreground">View and manage all your events.</p>
          </div>
          <Link to="/org/events/create">
            <Button size="sm" className="sm:size-default">
              <PlusCircle className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Create Event</span>
              <span className="sm:hidden">Create</span>
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        ) : events && events.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {events.map((event: any) => {
              const eventData = eventRevenues?.[event.id] || { grossByCurrency: {}, ticketsSold: 0 };
              const eventCurrency = (event as any)?.currency || 'NGN';

              return (
                <Card key={event.id} className="overflow-hidden">
                  <div className="h-32 bg-secondary">
                    {event.image_url ? (
                      <img
                        src={event.image_url}
                        alt={event.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Calendar className="h-12 w-12 text-muted-foreground" />
                      </div>
                    )}
                  </div>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="font-semibold truncate">{event.title}</h3>
                      <Badge variant={event.is_active ? "default" : "secondary"}>
                        {event.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    
                    <div className="space-y-2 text-sm text-muted-foreground mb-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        <span>{event.event_date ? format(new Date(event.event_date), 'MMM d, yyyy • h:mm a') : 'Date TBD'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4" />
                        <span className="truncate">{event.venue}</span>
                      </div>
                    </div>

                    {/* Revenue Section — per paid currency, excluding Transaction fee/VAT */}
                    <div className="bg-secondary/50 rounded-lg p-3 mb-3 space-y-2">
                      <MultiCurrencyRevenueSummary
                        grossByCurrency={eventData.grossByCurrency}
                        commissionRatePercent={ticketCommission}
                        listingCurrency={eventCurrency}
                        size="sm"
                      />
                      <div className="text-xs text-muted-foreground">
                        {eventData.ticketsSold} tickets sold
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Link to={`/org/events/${event.id}`} className="flex-1">
                        <Button variant="outline" size="sm" className="w-full">
                          <Settings className="mr-2 h-4 w-4" />
                          Manage
                        </Button>
                      </Link>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => {
                                setEventToCopy(event);
                                setCopyDialogOpen(true);
                              }}
                              disabled={duplicateEvent.isPending}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>Duplicate event</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => {
                                setEventToDelete(event);
                                setDeleteDialogOpen(true);
                              }}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>Delete event</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <Link to={`/events/${event.id}`}>
                        <Button variant="ghost" size="sm">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="py-16 text-center">
              <Calendar className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Events Yet</h3>
              <p className="text-muted-foreground mb-4">
                Create your first event to start selling tickets.
              </p>
              <Link to="/org/events/create">
                <Button>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Create Your First Event
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      <AlertDialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Duplicate Event</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to duplicate "{eventToCopy?.title}"? A new copy will be created
              with the same settings but without ticket sales data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (eventToCopy) {
                  duplicateEvent.mutate(eventToCopy.id);
                  setCopyDialogOpen(false);
                  setEventToCopy(null);
                }
              }}
            >
              Duplicate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Event</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{eventToDelete?.title}"? This will permanently delete
              the event and all its ticket types. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (eventToDelete) {
                  deleteEvent.mutate(eventToDelete.id);
                  setDeleteDialogOpen(false);
                  setEventToDelete(null);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </OrganizationLayout>
  );
};

export default ManageEvents;