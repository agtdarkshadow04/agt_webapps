import { useEffect, useState } from 'react';
import { apiRequest } from '@agt/core/lib/client';
import type { IamStatus } from '../lib/api';
import { formatTranslation } from '../translations';
import { useAdmin } from './context';

/** Where the operator sets what AGT sign-in is missing (IAM-1). */
const missingName = (missing: IamStatus['missing'][number]) => (missing === 'apiKey' ? 'AGT_DISPATCH_IAM_API_KEY' : `iam.${missing}`);

/** AGT sign-in's status, below its switch in the Settings tab (IAM-1). */
export function IamStatusNote({ revision }: { revision: number }) {
  const { t } = useAdmin();
  const [iam, setIam] = useState<IamStatus | null>(null);
  useEffect(() => {
    let gone = false;
    apiRequest<IamStatus>('/api/admin/iam')
      .then((status) => { if (!gone) setIam(status); })
      .catch(() => { if (!gone) setIam(null); });
    return () => { gone = true; };
  }, [revision]);
  if (!iam) return null;
  return (
    <p className={iam.enabled && !iam.available ? 'admin-notice danger' : 'admin-notice'} role="status">
      {iam.available ? t.iamStatusAvailable : !iam.enabled ? t.iamStatusOff
        : formatTranslation(t.iamStatusMissing, { missing: iam.missing.map(missingName).join(', ') })}
    </p>
  );
}
