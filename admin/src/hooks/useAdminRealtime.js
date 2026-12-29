import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSocket } from '../services/socket.js';
import { useToast } from '../context/ToastContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { playNewOrderChime, unlockAudio } from '../services/sound.js';
import { syncExistingPushSubscription } from '../services/push.js';

export function useAdminRealtime() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [connected, setConnected] = useState(false);
  const [incomingOrder, setIncomingOrder] = useState(null);

  // Unlock Web Audio on first user interaction + silently keep push subscription synced forever
  useEffect(() => {
    const onInteract = () => unlockAudio();
    window.addEventListener('pointerdown', onInteract, { once: true });
    if (isAdmin) {
      syncExistingPushSubscription().catch(() => {});
    }
    return () => window.removeEventListener('pointerdown', onInteract);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    const socket = getSocket();

    const patchList = (list, { itemId, availability, availabilityVersion }) => {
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

    const onConnect = () => {
      setConnected(true);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['quick-controls'] });
      queryClient.invalidateQueries({ queryKey: ['menu'] });
    };

    const onDisconnect = () => setConnected(false);

    const onAvailability = (payload) => {
      queryClient.setQueriesData({ queryKey: ['quick-controls'] }, (old) =>
        old ? { ...old, items: patchList(old.items, payload) } : old
      );
      queryClient.setQueriesData({ queryKey: ['menu'] }, (old) =>
        old ? { ...old, items: patchList(old.items, payload) } : old
      );
    };

    const onOrderEvent = (eventName) => (payload) => {
      const order = payload?.order;
      if (!order) return;
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.setQueryData(['order', order._id], (old) =>
        old ? { ...old, order } : old
      );
      if (eventName === 'order:paid') {
        playNewOrderChime().catch(() => {});
        setIncomingOrder(order);
        toast?.info(
          `New paid order ${order.orderNumber} from ${order.customerSnapshot.fullName} (₹${order.totalAmount})`,
          6000
        );
      } else if (order.status !== 'PAID_AWAITING_ACCEPTANCE') {
        setIncomingOrder((cur) => (cur && cur._id === order._id ? null : cur));
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('menu:availability.updated', onAvailability);
    socket.on('order:paid', onOrderEvent('order:paid'));
    socket.on('order:accepted', onOrderEvent('order:accepted'));
    socket.on('order:preparing', onOrderEvent('order:preparing'));
    socket.on('order:ready', onOrderEvent('order:ready'));
    socket.on('order:completed', onOrderEvent('order:completed'));
    socket.on('order:rejected', onOrderEvent('order:rejected'));
    socket.on('order:eta.updated', onOrderEvent('order:eta.updated'));

    if (socket.connected) setConnected(true);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('menu:availability.updated', onAvailability);
      socket.off('order:paid');
      socket.off('order:accepted');
      socket.off('order:preparing');
      socket.off('order:ready');
      socket.off('order:completed');
      socket.off('order:rejected');
      socket.off('order:eta.updated');
    };
  }, [isAdmin, queryClient, toast]);

  return {
    connected,
    incomingOrder,
    clearIncomingOrder: () => setIncomingOrder(null),
  };
}
