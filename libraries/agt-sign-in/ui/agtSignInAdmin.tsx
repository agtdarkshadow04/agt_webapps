/** AGT sign-in in the Admin dashboard: its members in the Members tab, and its status in the Settings tab. */
import { useEffect, useState } from 'react';
import type { CoreAdminTranslations } from '@agt/core/lib/adminTranslations';
import type { AdminMember } from '@agt/core/lib/members';
import { envName } from '@agt/core/lib/names';
import { formatTranslation } from '@agt/core/lib/translations';
import { useAdmin } from '@agt/core/ui/admin/context';
import type { AgtSignInAdminTranslations } from '../lib/adminTranslations';
import { AGT_ACCOUNT, getIamStatus } from '../lib/agtSignIn';
import type { AgtMemberFields, IamStatus } from '../lib/agtSignIn';

/** For the `otherAccounts` of an app's `MembersAdmin` (IAM-7, IAM-8). */
export const agtAccountsAdmin = {
  [AGT_ACCOUNT]: {
    label: (t: AgtSignInAdminTranslations) => t.memberAgt,
    managedNote: (t: AgtSignInAdminTranslations) => t.memberManagedByIam,
    details: (member: AdminMember, t: AgtSignInAdminTranslations) => {
      const { agtTravellerId, iamPermission } = member as AdminMember & AgtMemberFields;
      return formatTranslation(t.memberAgtDetails, { id: agtTravellerId ?? '', tier: iamPermission ?? '' });
    },
  },
};

/** AGT sign-in's status, below its switch (IAM-1). */
function IamStatusNote({ revision }: { revision: number }) {
  const { t, definition } = useAdmin<CoreAdminTranslations & AgtSignInAdminTranslations>();
  const [iam, setIam] = useState<IamStatus | null>(null);
  useEffect(() => {
    let gone = false;
    getIamStatus()
      .then((status) => { if (!gone) setIam(status); })
      .catch(() => { if (!gone) setIam(null); });
    return () => { gone = true; };
  }, [revision]);
  if (!iam) return null;
  // Where the operator sets what is missing.
  const missing = iam.missing.map((item) => (item === 'apiKey' ? envName(definition.slug, 'IAM_API_KEY') : `iam.${item}`));
  return (
    <p className={iam.enabled && !iam.available ? 'admin-notice danger' : 'admin-notice'} role="status">
      {iam.available ? t.iamStatusAvailable : !iam.enabled ? t.iamStatusOff : formatTranslation(t.iamStatusMissing, { missing: missing.join(', ') })}
    </p>
  );
}

/** For the `settingNotes` of an app's `AdminDefinition`. */
export const agtSignInSettingNotes = { 'iam.enabled': IamStatusNote };
