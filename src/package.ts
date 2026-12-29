/**
 * The package's Linked registration: its shapes register under
 * `@linked.cm/motion`, so their node-shape IRIs are this package's
 * (`https://linked.cm/shape/motion/<Shape>`).
 */
import { linkedPackage } from '@_linked/core/utils/Package';

export const { linkedShape, packageName } = linkedPackage('@linked.cm/motion');
