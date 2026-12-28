/** The Admin dashboard's strings of AGT sign-in, in every language (§17). The public pages never load them. */
import type { Locale } from '@agt/core/lib/translations';

const english = {
  memberAgt: 'AGT',
  memberAgtDetails: 'AGT traveller ID {{id}} · tier {{tier}}',
  iamStatusAvailable: 'AGT sign-in is on: members can sign in with their AGT account.',
  iamStatusOff: 'AGT sign-in is off.',
  iamStatusMissing: 'AGT sign-in is on but not available. Missing: {{missing}}.',
  memberManagedByIam: 'AGT IAM sets this member\'s name, role, security level and password: you can only activate, deactivate or delete them.',
};

export type AgtSignInAdminTranslations = Readonly<Record<keyof typeof english, string>>;

export const AGT_SIGN_IN_ADMIN_TRANSLATIONS: Record<Locale, AgtSignInAdminTranslations> = {
  en: english,
  fr: {
    memberAgt: 'AGT',
    memberAgtDetails: 'ID de voyageur AGT {{id}} · niveau {{tier}}',
    iamStatusAvailable: 'La connexion AGT est activée : les membres peuvent se connecter avec leur compte AGT.',
    iamStatusOff: 'La connexion AGT est désactivée.',
    iamStatusMissing: 'La connexion AGT est activée mais indisponible. Manquant : {{missing}}.',
    memberManagedByIam: 'AGT IAM définit le nom, le rôle, le niveau de sécurité et le mot de passe de ce membre : vous pouvez seulement l’activer, le désactiver ou le supprimer.',
  },
  de: {
    memberAgt: 'AGT',
    memberAgtDetails: 'AGT-Traveller-ID {{id}} · Stufe {{tier}}',
    iamStatusAvailable: 'Die AGT-Anmeldung ist an: Mitglieder können sich mit ihrem AGT-Konto anmelden.',
    iamStatusOff: 'Die AGT-Anmeldung ist aus.',
    iamStatusMissing: 'Die AGT-Anmeldung ist an, aber nicht verfügbar. Es fehlt: {{missing}}.',
    memberManagedByIam: 'AGT IAM legt Namen, Rolle, Sicherheitsstufe und Passwort dieses Mitglieds fest: Sie können es nur aktivieren, deaktivieren oder löschen.',
  },
  es: {
    memberAgt: 'AGT',
    memberAgtDetails: 'ID de viajero AGT {{id}} · nivel {{tier}}',
    iamStatusAvailable: 'El inicio de sesión AGT está activado: los miembros pueden iniciar sesión con su cuenta AGT.',
    iamStatusOff: 'El inicio de sesión AGT está desactivado.',
    iamStatusMissing: 'El inicio de sesión AGT está activado pero no disponible. Falta: {{missing}}.',
    memberManagedByIam: 'AGT IAM fija el nombre, el rol, el nivel de seguridad y la contraseña de este miembro: solo puedes activarlo, desactivarlo o eliminarlo.',
  },
  pt: {
    memberAgt: 'AGT',
    memberAgtDetails: 'ID de viajante AGT {{id}} · nível {{tier}}',
    iamStatusAvailable: 'O login AGT está ativado: os membros podem entrar com a conta AGT.',
    iamStatusOff: 'O login AGT está desativado.',
    iamStatusMissing: 'O login AGT está ativado, mas indisponível. Falta: {{missing}}.',
    memberManagedByIam: 'O AGT IAM define o nome, o papel, o nível de segurança e a senha deste membro: você só pode ativá-lo, desativá-lo ou excluí-lo.',
  },
  it: {
    memberAgt: 'AGT',
    memberAgtDetails: 'ID viaggiatore AGT {{id}} · livello {{tier}}',
    iamStatusAvailable: 'L’accesso AGT è attivo: i membri possono accedere con il loro account AGT.',
    iamStatusOff: 'L’accesso AGT è disattivato.',
    iamStatusMissing: 'L’accesso AGT è attivo ma non disponibile. Manca: {{missing}}.',
    memberManagedByIam: 'AGT IAM stabilisce nome, ruolo, livello di sicurezza e password di questo membro: puoi solo attivarlo, disattivarlo o eliminarlo.',
  },
  th: {
    memberAgt: 'AGT',
    memberAgtDetails: 'รหัสนักเดินทาง AGT {{id}} · ระดับ {{tier}}',
    iamStatusAvailable: 'การเข้าสู่ระบบด้วย AGT เปิดอยู่: สมาชิกเข้าสู่ระบบด้วยบัญชี AGT ได้',
    iamStatusOff: 'การเข้าสู่ระบบด้วย AGT ปิดอยู่',
    iamStatusMissing: 'การเข้าสู่ระบบด้วย AGT เปิดอยู่แต่ใช้งานไม่ได้ ยังขาด: {{missing}}',
    memberManagedByIam: 'AGT IAM กำหนดชื่อ บทบาท ระดับความปลอดภัย และรหัสผ่านของสมาชิกนี้ คุณทำได้เพียงเปิดใช้งาน ปิดใช้งาน หรือลบ',
  },
  zh: {
    memberAgt: 'AGT',
    memberAgtDetails: 'AGT 旅行者 ID {{id}} · 级别 {{tier}}',
    iamStatusAvailable: 'AGT 登录已开启：成员可以使用 AGT 账户登录。',
    iamStatusOff: 'AGT 登录已关闭。',
    iamStatusMissing: 'AGT 登录已开启但不可用。缺少：{{missing}}。',
    memberManagedByIam: '此成员的名称、角色、安全级别和密码由 AGT IAM 设定：你只能启用、停用或删除该成员。',
  },
  hi: {
    memberAgt: 'AGT',
    memberAgtDetails: 'AGT ट्रैवलर ID {{id}} · स्तर {{tier}}',
    iamStatusAvailable: 'AGT साइन इन चालू है: सदस्य अपने AGT खाते से साइन इन कर सकते हैं।',
    iamStatusOff: 'AGT साइन इन बंद है।',
    iamStatusMissing: 'AGT साइन इन चालू है पर उपलब्ध नहीं है। कमी: {{missing}}।',
    memberManagedByIam: 'AGT IAM इस सदस्य का नाम, भूमिका, सुरक्षा स्तर और पासवर्ड तय करता है: आप केवल इसे सक्रिय, निष्क्रिय या हटा सकते हैं।',
  },
  ja: {
    memberAgt: 'AGT',
    memberAgtDetails: 'AGT トラベラー ID {{id}} · ティア {{tier}}',
    iamStatusAvailable: 'AGT サインインはオンです。メンバーは AGT アカウントでサインインできます。',
    iamStatusOff: 'AGT サインインはオフです。',
    iamStatusMissing: 'AGT サインインはオンですが利用できません。不足: {{missing}}。',
    memberManagedByIam: 'このメンバーの名前、役割、セキュリティレベル、パスワードは AGT IAM が設定します。有効化、無効化、削除のみ行えます。',
  },
};
