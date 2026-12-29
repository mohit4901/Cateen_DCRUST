import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSocket } from '../services/socket.js';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { syncExistingPushSubscription } from '../services/push.js';

/**
 * Global live synchronization hook:
 * - Updates TanStack Query menu caches immediately on `menu:availability.updated`
 *   using version-aware merging (no stale overwrite).
 * - Syncs cart availability warnings live without page refresh.
 * - Re-fetches fresh availability on Socket.IO reconnect and browser tab resume.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();
  const { syncItemAvailability } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const [connected, setConnected] = useState(false);

  // Silent 1-time-per-device subscription sync for students who already allowed alerts
  useEffect(() => {
    if (user?._id) {
      syncExistingPushSubscription().catch(() => {});
    }
  }, [user?._id]);

  useEffect(() => {
    const socket = getSocket();

    const applyAvailabilityPatch = (payload) => {
      const { itemId, availability, availabilityVersion } = payload;

      const patchList = (list) => {
        if (!Array.isArray(list)) return list;
        return list.map((item) => {
          if (item._id !== itemId) return item;
          if (
            typeof availabilityVersion === 'number' &&
            typeof item.availabilityVersion === 'number' &&
            availabilityVersion < item.availabilityVersion
          ) {
            return item;
          }
          return { ...item, availability, availabilityVersion };
        });
      };

      queryClient.setQueriesData({ queryKey: ['menu'] }, (old) => {
        if (!old || !Array.isArray(old.items)) return old;
        return { ...old, items: patchList(old.items) };
      });

      queryClient.setQueriesData({ queryKey: ['quick-controls'] }, (old) => {
        if (!old || !Array.isArray(old.items)) return old;
        return { ...old, items: patchList(old.items) };
      });

      syncItemAvailability(payload);
    };

    const onConnect = () => {
      setConnected(true);
      // Reconcile fresh availability from server after reconnect
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      queryClient.invalidateQueries({ queryKey: ['canteen-status'] });
    };

    const onDisconnect = () => setConnected(false);

    const onAvailability = (payload) => {
      applyAvailabilityPatch(payload);
    };

    const onCanteenStatus = (payload) => {
      queryClient.setQueryData(['canteen-status'], (old) =>
        old ? { ...old, status: payload.status } : old
      );
      queryClient.invalidateQueries({ queryKey: ['menu'] });
    };

    const onOrderEvent = (eventName) => (payload) => {
      const order = payload?.order;
      if (!order) return;
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.setQueryData(['order', order._id], (old) =>
        old ? { ...old, order } : old
      );

      if (user?.role === 'ADMIN' && eventName === 'order:paid') {
        toast?.info(`New paid order ${order.orderNumber} from ${order.customerSnapshot.fullName} (₹${order.totalAmount})`, 6000);
      } else if (user?.role === 'STUDENT') {
        if (eventName === 'order:accepted') {
          toast?.success(`Order ${order.orderNumber} accepted! ETA ~${order.estimatedPrepMinutes} mins.`);
        } else if (eventName === 'order:ready') {
          toast?.success(`Order ${order.orderNumber} is ready for pickup!`, 6000);
        } else if (eventName === 'order:rejected') {
          toast?.error(`Order ${order.orderNumber} rejected. Refund initiated.`);
        }
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('menu:availability.updated', onAvailability);
    socket.on('canteen:status.updated', onCanteenStatus);
    socket.on('order:paid', onOrderEvent('order:paid'));
    socket.on('order:accepted', onOrderEvent('order:accepted'));
    socket.on('order:preparing', onOrderEvent('order:preparing'));
    socket.on('order:ready', onOrderEvent('order:ready'));
    socket.on('order:completed', onOrderEvent('order:completed'));
    socket.on('order:rejected', onOrderEvent('order:rejected'));
    socket.on('order:eta.updated', onOrderEvent('order:eta.updated'));

    if (socket.connected) setConnected(true);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        queryClient.invalidateQueries({ queryKey: ['menu'] });
        queryClient.invalidateQueries({ queryKey: ['canteen-status'] });
        queryClient.invalidateQueries({ queryKey: ['orders'] });
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('menu:availability.updated', onAvailability);
      socket.off('canteen:status.updated', onCanteenStatus);
      socket.off('order:paid');
      socket.off('order:accepted');
      socket.off('order:preparing');
      socket.off('order:ready');
      socket.off('order:completed');
      socket.off('order:rejected');
      socket.off('order:eta.updated');
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [queryClient, syncItemAvailability, user?.id, user?.role, toast]);

  return { connected };
}
