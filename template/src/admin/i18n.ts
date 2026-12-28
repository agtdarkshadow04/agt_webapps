/** The dashboard's strings that are the app's own, in every language. */
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '@agt/agt-sign-in/lib/adminTranslations';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import type { Locale } from '@agt/core/lib/translations';

const en = {
  backupNotes: 'Notes',
  membersIntro: 'Members sign in on the public site. Editors write, change and delete notes; everyone reads them. You create local members here, with a username and password. AGT members are created by their first AGT sign-in, and AGT IAM sets their name and role.',
  memberDisplayNameHelp: 'Shown as the author of this member\'s notes. 1–42 characters, unique ignoring case.',
  confirmDeleteMember: 'Delete {{name}}? Their sessions end. Their notes stay, with this name as the author. This cannot be undone.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.en,
  ...CORE_ADMIN_TRANSLATIONS.en,
};

export type AdminTranslations = Readonly<Record<keyof typeof en, string>>;

const fr: AdminTranslations = {
  backupNotes: 'Notes',
  membersIntro: 'Les membres se connectent sur le site public. Les rédacteurs écrivent, modifient et suppriment les notes ; tout le monde les lit. Vous créez ici les membres locaux, avec un nom d’utilisateur et un mot de passe. Les membres AGT sont créés à leur première connexion AGT, et AGT IAM définit leur nom et leur rôle.',
  memberDisplayNameHelp: 'Affiché comme auteur des notes de ce membre. 1 à 42 caractères, unique sans tenir compte de la casse.',
  confirmDeleteMember: 'Supprimer {{name}} ? Ses sessions prennent fin. Ses notes restent, avec ce nom comme auteur. Cette action est irréversible.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.fr,
  ...CORE_ADMIN_TRANSLATIONS.fr,
};

const de: AdminTranslations = {
  backupNotes: 'Notizen',
  membersIntro: 'Mitglieder melden sich auf der öffentlichen Website an. Redakteure schreiben, ändern und löschen Notizen; alle können sie lesen. Lokale Mitglieder erstellen Sie hier mit Benutzername und Passwort. AGT-Mitglieder entstehen bei ihrer ersten AGT-Anmeldung, und AGT IAM legt ihren Namen und ihre Rolle fest.',
  memberDisplayNameHelp: 'Wird als Autor der Notizen dieses Mitglieds angezeigt. 1–42 Zeichen, eindeutig ohne Beachtung der Groß- und Kleinschreibung.',
  confirmDeleteMember: '{{name}} löschen? Die Sitzungen enden. Die Notizen bleiben mit diesem Namen als Autor erhalten. Das kann nicht rückgängig gemacht werden.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.de,
  ...CORE_ADMIN_TRANSLATIONS.de,
};

const es: AdminTranslations = {
  backupNotes: 'Notas',
  membersIntro: 'Los miembros inician sesión en el sitio público. Los editores escriben, cambian y eliminan notas; todos las leen. Aquí creas miembros locales, con nombre de usuario y contraseña. Los miembros AGT se crean en su primer inicio de sesión AGT, y AGT IAM define su nombre y su rol.',
  memberDisplayNameHelp: 'Se muestra como autor de las notas de este miembro. De 1 a 42 caracteres, único sin distinguir mayúsculas.',
  confirmDeleteMember: '¿Eliminar a {{name}}? Sus sesiones terminan. Sus notas se conservan con este nombre como autor. No se puede deshacer.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.es,
  ...CORE_ADMIN_TRANSLATIONS.es,
};

const pt: AdminTranslations = {
  backupNotes: 'Notas',
  membersIntro: 'Os membros entram no site público. Os editores escrevem, alteram e excluem notas; todos as leem. Aqui você cria membros locais, com nome de usuário e senha. Os membros AGT são criados no primeiro login AGT, e o AGT IAM define o nome e a função deles.',
  memberDisplayNameHelp: 'Exibido como autor das notas deste membro. 1 a 42 caracteres, único sem diferenciar maiúsculas.',
  confirmDeleteMember: 'Excluir {{name}}? As sessões terminam. As notas permanecem, com este nome como autor. Isso não pode ser desfeito.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.pt,
  ...CORE_ADMIN_TRANSLATIONS.pt,
};

const it: AdminTranslations = {
  backupNotes: 'Note',
  membersIntro: 'I membri accedono dal sito pubblico. I redattori scrivono, modificano ed eliminano le note; tutti le leggono. Qui crei i membri locali, con nome utente e password. I membri AGT vengono creati al loro primo accesso AGT, e AGT IAM ne imposta nome e ruolo.',
  memberDisplayNameHelp: 'Mostrato come autore delle note di questo membro. 1–42 caratteri, univoco senza distinguere le maiuscole.',
  confirmDeleteMember: 'Eliminare {{name}}? Le sue sessioni terminano. Le sue note restano, con questo nome come autore. L’operazione è irreversibile.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.it,
  ...CORE_ADMIN_TRANSLATIONS.it,
};

const th: AdminTranslations = {
  backupNotes: 'บันทึก',
  membersIntro: 'สมาชิกลงชื่อเข้าใช้บนเว็บไซต์สาธารณะ บรรณาธิการเขียน แก้ไข และลบบันทึก ทุกคนอ่านได้ คุณสร้างสมาชิกภายในได้ที่นี่ด้วยชื่อผู้ใช้และรหัสผ่าน สมาชิก AGT จะถูกสร้างเมื่อลงชื่อเข้าใช้ AGT ครั้งแรก และ AGT IAM กำหนดชื่อและบทบาทของสมาชิก',
  memberDisplayNameHelp: 'แสดงเป็นผู้เขียนบันทึกของสมาชิกนี้ 1–42 อักขระ และต้องไม่ซ้ำกันโดยไม่คำนึงถึงตัวพิมพ์เล็กใหญ่',
  confirmDeleteMember: 'ลบ {{name}} หรือไม่ เซสชันจะสิ้นสุด บันทึกยังคงอยู่โดยใช้ชื่อนี้เป็นผู้เขียน การดำเนินการนี้ย้อนกลับไม่ได้',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.th,
  ...CORE_ADMIN_TRANSLATIONS.th,
};

const zh: AdminTranslations = {
  backupNotes: '笔记',
  membersIntro: '成员在公开网站上登录。编辑撰写、更改和删除笔记；所有人都可以阅读。你在这里用用户名和密码创建本地成员。AGT 成员在首次 AGT 登录时创建，其名称和角色由 AGT IAM 设置。',
  memberDisplayNameHelp: '显示为该成员所写笔记的作者。1–42 个字符，不区分大小写且必须唯一。',
  confirmDeleteMember: '要删除 {{name}} 吗？其会话将结束。其笔记会保留，并以该名称作为作者。此操作无法撤销。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.zh,
  ...CORE_ADMIN_TRANSLATIONS.zh,
};

const hi: AdminTranslations = {
  backupNotes: 'नोट',
  membersIntro: 'सदस्य सार्वजनिक साइट पर साइन इन करते हैं। संपादक नोट लिखते, बदलते और हटाते हैं; सभी उन्हें पढ़ते हैं। यहाँ आप उपयोगकर्ता नाम और पासवर्ड के साथ स्थानीय सदस्य बनाते हैं। AGT सदस्य अपने पहले AGT साइन-इन पर बनते हैं, और AGT IAM उनका नाम और भूमिका तय करता है।',
  memberDisplayNameHelp: 'इस सदस्य के नोट के लेखक के रूप में दिखता है। 1–42 अक्षर, बड़े-छोटे अक्षरों की परवाह किए बिना अद्वितीय।',
  confirmDeleteMember: '{{name}} को हटाएँ? उनके सत्र समाप्त हो जाएँगे। उनके नोट इस नाम को लेखक के रूप में रखते हुए बने रहेंगे। इसे वापस नहीं किया जा सकता।',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.hi,
  ...CORE_ADMIN_TRANSLATIONS.hi,
};

const ja: AdminTranslations = {
  backupNotes: 'メモ',
  membersIntro: 'メンバーは公開サイトでサインインします。編集者はメモの作成、変更、削除ができ、閲覧は誰でもできます。ここでは、ユーザー名とパスワードでローカルメンバーを作成します。AGT メンバーは最初の AGT サインイン時に作成され、名前と役割は AGT IAM が設定します。',
  memberDisplayNameHelp: 'このメンバーのメモの著者として表示されます。1～42 文字で、大文字と小文字を区別せずに一意である必要があります。',
  confirmDeleteMember: '{{name}} を削除しますか？セッションは終了します。メモはこの名前を著者として残ります。元に戻せません。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.ja,
  ...CORE_ADMIN_TRANSLATIONS.ja,
};

export const ADMIN_TRANSLATIONS: Record<Locale, AdminTranslations> = { en, fr, de, es, pt, it, th, zh, hi, ja };

export const getAdminTranslations = (locale: string): AdminTranslations => ADMIN_TRANSLATIONS[locale as Locale] ?? en;
