import { createContext, useContext } from 'react';
import { defaultSiteSettings } from '../../shared/site-settings.js';

// Published storefront design, plus the delivery fee the server reports (null while unknown).
export const SiteContext = createContext(defaultSiteSettings);
export const ShippingContext = createContext(null);
export const useSiteSettings = () => useContext(SiteContext);
export const useShippingFee = () => useContext(ShippingContext);
