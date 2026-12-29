/** The dashboard's strings that are the app's own, in every language. */
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '@agt/agt-sign-in/lib/adminTranslations';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import type { Locale } from '@agt/core/lib/translations';

const en = {
  tabEvents: 'Events',
  tabHolidays: 'National holidays',
  tabChangeLog: 'Change log',
  membersIntro: 'Members sign in on the calendar to submit events without verification; Moderators also review submissions there. Local members get a username and password here; AGT members are created by their first AGT sign-in. A role change, deactivation, password reset or deletion signs the member out.',
  memberDisplayNameHelp: 'Shown as the submitter of this member’s events. 1–42 characters, unique ignoring case.',
  confirmDeleteMember: 'Delete {{name}}? Their events stay, without a submitter.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.en,
  ...CORE_ADMIN_TRANSLATIONS.en,
};

export type AdminTranslations = Readonly<Record<keyof typeof en, string>>;

const fr: AdminTranslations = {
  tabEvents: 'Événements',
  tabHolidays: 'Fêtes nationales',
  tabChangeLog: 'Journal des modifications',
  membersIntro: 'Les membres se connectent sur le calendrier pour proposer des événements sans vérification ; les modérateurs y examinent aussi les propositions. Les membres locaux reçoivent ici un nom d’utilisateur et un mot de passe ; les membres AGT sont créés lors de leur première connexion AGT. Un changement de rôle, une désactivation, une réinitialisation du mot de passe ou une suppression déconnecte le membre.',
  memberDisplayNameHelp: 'Affiché comme auteur de la proposition des événements de ce membre. 1 à 42 caractères, unique sans tenir compte de la casse.',
  confirmDeleteMember: 'Supprimer {{name}} ? Ses événements restent, sans auteur.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.fr,
  ...CORE_ADMIN_TRANSLATIONS.fr,
};

const de: AdminTranslations = {
  tabEvents: 'Ereignisse',
  tabHolidays: 'Nationalfeiertage',
  tabChangeLog: 'Änderungsprotokoll',
  membersIntro: 'Mitglieder melden sich im Kalender an, um Ereignisse ohne Verifizierung einzureichen; Moderatoren prüfen dort auch Einreichungen. Lokale Mitglieder erhalten hier Benutzername und Passwort; AGT-Mitglieder werden bei ihrer ersten AGT-Anmeldung angelegt. Eine Rollenänderung, Deaktivierung, Passwortrücksetzung oder Löschung meldet das Mitglied ab.',
  memberDisplayNameHelp: 'Wird als Einreicher der Ereignisse dieses Mitglieds angezeigt. 1–42 Zeichen, eindeutig ohne Beachtung der Groß- und Kleinschreibung.',
  confirmDeleteMember: '{{name}} löschen? Die Ereignisse bleiben erhalten, ohne Einreichenden.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.de,
  ...CORE_ADMIN_TRANSLATIONS.de,
};

const es: AdminTranslations = {
  tabEvents: 'Eventos',
  tabHolidays: 'Fiestas nacionales',
  tabChangeLog: 'Registro de cambios',
  membersIntro: 'Los miembros inician sesión en el calendario para enviar eventos sin verificación; los moderadores también revisan allí los envíos. Los miembros locales reciben aquí un nombre de usuario y una contraseña; los miembros AGT se crean en su primer inicio de sesión AGT. Un cambio de rol, una desactivación, un restablecimiento de contraseña o una eliminación cierra la sesión del miembro.',
  memberDisplayNameHelp: 'Se muestra como remitente de los eventos de este miembro. De 1 a 42 caracteres, único sin distinguir mayúsculas.',
  confirmDeleteMember: '¿Eliminar a {{name}}? Sus eventos se conservan, sin remitente.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.es,
  ...CORE_ADMIN_TRANSLATIONS.es,
};

const pt: AdminTranslations = {
  tabEvents: 'Eventos',
  tabHolidays: 'Feriados nacionais',
  tabChangeLog: 'Registro de alterações',
  membersIntro: 'Os membros entram no calendário para enviar eventos sem verificação; os moderadores também revisam os envios lá. Membros locais recebem aqui um nome de usuário e uma senha; membros AGT são criados no primeiro login AGT. Uma mudança de função, desativação, redefinição de senha ou exclusão desconecta o membro.',
  memberDisplayNameHelp: 'Exibido como quem enviou os eventos deste membro. De 1 a 42 caracteres, único sem diferenciar maiúsculas.',
  confirmDeleteMember: 'Excluir {{name}}? Os eventos dele permanecem, sem remetente.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.pt,
  ...CORE_ADMIN_TRANSLATIONS.pt,
};

const it: AdminTranslations = {
  tabEvents: 'Eventi',
  tabHolidays: 'Festività nazionali',
  tabChangeLog: 'Registro modifiche',
  membersIntro: 'I membri accedono al calendario per inviare eventi senza verifica; i moderatori vi esaminano anche gli invii. I membri locali ricevono qui nome utente e password; i membri AGT vengono creati al primo accesso AGT. Un cambio di ruolo, una disattivazione, una reimpostazione della password o un’eliminazione disconnette il membro.',
  memberDisplayNameHelp: 'Mostrato come autore dell’invio degli eventi di questo membro. Da 1 a 42 caratteri, unico senza distinzione tra maiuscole e minuscole.',
  confirmDeleteMember: 'Eliminare {{name}}? I suoi eventi restano, senza mittente.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.it,
  ...CORE_ADMIN_TRANSLATIONS.it,
};

const th: AdminTranslations = {
  tabEvents: 'กิจกรรม',
  tabHolidays: 'วันหยุดประจำชาติ',
  tabChangeLog: 'บันทึกการเปลี่ยนแปลง',
  membersIntro: 'สมาชิกเข้าสู่ระบบในปฏิทินเพื่อส่งกิจกรรมโดยไม่ต้องยืนยันตัวตน และผู้ดูแลเนื้อหาจะตรวจสอบรายการที่ส่งที่นั่นด้วย สมาชิกภายในระบบได้รับชื่อผู้ใช้และรหัสผ่านที่นี่ ส่วนสมาชิก AGT จะถูกสร้างเมื่อเข้าสู่ระบบด้วย AGT ครั้งแรก การเปลี่ยนบทบาท การปิดใช้งาน การรีเซ็ตรหัสผ่าน หรือการลบ จะทำให้สมาชิกออกจากระบบ',
  memberDisplayNameHelp: 'แสดงเป็นผู้ส่งกิจกรรมของสมาชิกนี้ 1–42 ตัวอักษร ไม่ซ้ำกันโดยไม่คำนึงถึงตัวพิมพ์เล็กใหญ่',
  confirmDeleteMember: 'ลบ {{name}} หรือไม่ กิจกรรมของสมาชิกนี้ยังอยู่ แต่จะไม่มีผู้ส่ง',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.th,
  ...CORE_ADMIN_TRANSLATIONS.th,
};

const zh: AdminTranslations = {
  tabEvents: '活动',
  tabHolidays: '国家节日',
  tabChangeLog: '更新日志',
  membersIntro: '成员在日历上登录后无需验证即可提交活动；版主也在那里审核提交内容。本地成员在此获得用户名和密码；AGT 成员在首次 AGT 登录时创建。更改角色、停用、重置密码或删除都会使该成员退出登录。',
  memberDisplayNameHelp: '显示为该成员所提交活动的提交者。1–42 个字符，不区分大小写且不得重复。',
  confirmDeleteMember: '删除 {{name}}？其活动会保留，但不再显示提交者。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.zh,
  ...CORE_ADMIN_TRANSLATIONS.zh,
};

const hi: AdminTranslations = {
  tabEvents: 'कार्यक्रम',
  tabHolidays: 'राष्ट्रीय अवकाश',
  tabChangeLog: 'परिवर्तन लॉग',
  membersIntro: 'सदस्य बिना सत्यापन के कार्यक्रम सबमिट करने के लिए कैलेंडर पर साइन इन करते हैं; मॉडरेटर वहीं सबमिशन की समीक्षा भी करते हैं। स्थानीय सदस्यों को यहाँ उपयोगकर्ता नाम और पासवर्ड मिलता है; AGT सदस्य अपने पहले AGT साइन-इन पर बनते हैं। भूमिका बदलने, निष्क्रिय करने, पासवर्ड रीसेट करने या हटाने पर सदस्य साइन आउट हो जाता है।',
  memberDisplayNameHelp: 'इस सदस्य के कार्यक्रमों के प्रस्तुतकर्ता के रूप में दिखता है। 1–42 अक्षर, बड़े-छोटे अक्षरों की परवाह किए बिना अद्वितीय।',
  confirmDeleteMember: '{{name}} को हटाएँ? उनके कार्यक्रम बने रहेंगे, बिना सबमिटर के।',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.hi,
  ...CORE_ADMIN_TRANSLATIONS.hi,
};

const ja: AdminTranslations = {
  tabEvents: 'イベント',
  tabHolidays: '祝日',
  tabChangeLog: '変更履歴',
  membersIntro: 'メンバーはカレンダーにサインインすると、認証なしでイベントを投稿できます。モデレーターはそこで投稿の確認も行います。ローカルメンバーにはここでユーザー名とパスワードを設定します。AGT メンバーは最初の AGT サインイン時に作成されます。役割の変更、無効化、パスワードのリセット、削除を行うと、そのメンバーはサインアウトされます。',
  memberDisplayNameHelp: 'このメンバーのイベントの提出者として表示されます。1～42 文字で、大文字と小文字を区別せずに一意である必要があります。',
  confirmDeleteMember: '{{name}} を削除しますか？イベントは投稿者なしで残ります。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.ja,
  ...CORE_ADMIN_TRANSLATIONS.ja,
};

export const ADMIN_TRANSLATIONS: Record<Locale, AdminTranslations> = { en, fr, de, es, pt, it, th, zh, hi, ja };

export const getAdminTranslations = (locale: string): AdminTranslations => ADMIN_TRANSLATIONS[locale as Locale] ?? en;
