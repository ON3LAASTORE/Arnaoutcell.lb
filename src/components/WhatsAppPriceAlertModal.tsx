import React from 'react';
import {
  PriceDropAlertModal,
  PriceDropAlertModalProps,
} from './PriceDropAlertModal';

export type WhatsAppPriceAlertModalProps = Omit<
  PriceDropAlertModalProps,
  'initialChannel'
>;

export const WhatsAppPriceAlertModal: React.FC<WhatsAppPriceAlertModalProps> = (
  props
) => <PriceDropAlertModal {...props} initialChannel="phone" />;

export default WhatsAppPriceAlertModal;
