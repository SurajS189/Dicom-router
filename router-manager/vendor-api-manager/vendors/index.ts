/**
 * @file  index.ts
 * @description Vendor registry. Add a vendor by adding one entry here.
 */

import { itdoseVendor } from './itdose.vendor';
import { VendorDefinition } from './vendor.type';
import { labmatVendor } from './labmat.vendor';

const VENDORS: Record<string, VendorDefinition> = {
    [itdoseVendor.key]: itdoseVendor,
    [labmatVendor.key]: labmatVendor,
};

export function getVendor(key: string | undefined): VendorDefinition | undefined {
    return key ? VENDORS[key.toUpperCase()] : undefined;
}

export { VendorDefinition };
