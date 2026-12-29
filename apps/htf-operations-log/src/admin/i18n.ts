/** The dashboard's strings that are the app's own, in every language. */
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '@agt/agt-sign-in/lib/adminTranslations';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import type { Locale } from '@agt/core/lib/translations';
import { DISCORD_ADMIN_TRANSLATIONS } from '@agt/discord/lib/adminTranslations';

const en = {
  backupLogs: 'Operations logs',
  membersIntro: 'Members sign in on the public site. Travellers write logs; Archivists also review and publish them; Managers also edit any log directly, published logs included. You create local members here, with a username and password. AGT members are created by their first AGT sign-in, and AGT IAM sets their name and role.',
  memberDisplayNameHelp: 'The member’s Traveller name: their logs are reported under it. 1–42 characters, unique ignoring case.',
  confirmDeleteMember: 'Delete {{name}}? Their sessions end. Their logs stay, with their Reporting Traveller. This cannot be undone.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.en,
  ...DISCORD_ADMIN_TRANSLATIONS.en,
  ...CORE_ADMIN_TRANSLATIONS.en,
};

export type AdminTranslations = Readonly<Record<keyof typeof en, string>>;

const fr: AdminTranslations = {
  backupLogs: 'Journaux d’opérations',
  membersIntro: 'Les membres se connectent sur le site public. Les voyageurs écrivent des journaux ; les archivistes les relisent et les publient aussi ; les gestionnaires modifient aussi directement n’importe quel journal, même publié. Vous créez ici les membres locaux, avec un nom d’utilisateur et un mot de passe. Les membres AGT sont créés à leur première connexion AGT, et AGT IAM définit leur nom et leur rôle.',
  memberDisplayNameHelp: 'Le nom de Voyageur du membre : ses journaux sont signalés sous ce nom. 1 à 42 caractères, unique sans tenir compte de la casse.',
  confirmDeleteMember: 'Supprimer {{name}} ? Ses sessions se terminent. Ses journaux restent, avec leur voyageur rapporteur. Cette action est irréversible.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.fr,
  ...DISCORD_ADMIN_TRANSLATIONS.fr,
  ...CORE_ADMIN_TRANSLATIONS.fr,
};

const de: AdminTranslations = {
  backupLogs: 'Einsatzberichte',
  membersIntro: 'Mitglieder melden sich auf der öffentlichen Seite an. Reisende schreiben Logs; Archivare prüfen und veröffentlichen sie außerdem; Verwalter bearbeiten zudem jeden Log direkt, auch veröffentlichte. Lokale Mitglieder legen Sie hier an, mit Benutzername und Passwort. AGT-Mitglieder entstehen bei ihrer ersten AGT-Anmeldung, und AGT IAM legt ihren Namen und ihre Rolle fest.',
  memberDisplayNameHelp: 'Der Reisendenname des Mitglieds: Seine Berichte werden unter diesem Namen gemeldet. 1–42 Zeichen, eindeutig ohne Beachtung der Groß- und Kleinschreibung.',
  confirmDeleteMember: '{{name}} löschen? Die Sitzungen enden. Die Logs bleiben, mit ihrem berichtenden Traveller. Das lässt sich nicht rückgängig machen.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.de,
  ...DISCORD_ADMIN_TRANSLATIONS.de,
  ...CORE_ADMIN_TRANSLATIONS.de,
};

const es: AdminTranslations = {
  backupLogs: 'Registros de operaciones',
  membersIntro: 'Los miembros inician sesión en el sitio público. Los viajeros escriben registros; los archivistas además los revisan y publican; los gestores también editan directamente cualquier registro, incluso publicado. Aquí creas los miembros locales, con usuario y contraseña. Los miembros AGT se crean en su primer inicio de sesión AGT, y AGT IAM fija su nombre y su rol.',
  memberDisplayNameHelp: 'El nombre de Viajero del miembro: sus registros se informan con él. De 1 a 42 caracteres, único sin distinguir mayúsculas.',
  confirmDeleteMember: '¿Eliminar a {{name}}? Sus sesiones terminan. Sus registros se quedan, con su viajero que informa. No se puede deshacer.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.es,
  ...DISCORD_ADMIN_TRANSLATIONS.es,
  ...CORE_ADMIN_TRANSLATIONS.es,
};

const pt: AdminTranslations = {
  backupLogs: 'Registros de operações',
  membersIntro: 'Os membros entram no site público. Viajantes escrevem registros; arquivistas também os revisam e publicam; gestores também editam diretamente qualquer registro, mesmo publicado. Aqui você cria membros locais, com nome de usuário e senha. Membros AGT são criados no primeiro login AGT, e o AGT IAM define o nome e a função deles.',
  memberDisplayNameHelp: 'O nome de Viajante do membro: seus registros são relatados com ele. De 1 a 42 caracteres, único sem distinguir maiúsculas.',
  confirmDeleteMember: 'Excluir {{name}}? As sessões dele terminam. Os registros ficam, com o viajante relator. Isso não pode ser desfeito.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.pt,
  ...DISCORD_ADMIN_TRANSLATIONS.pt,
  ...CORE_ADMIN_TRANSLATIONS.pt,
};

const it: AdminTranslations = {
  backupLogs: 'Registri delle operazioni',
  membersIntro: 'I membri accedono dal sito pubblico. I viaggiatori scrivono registri; gli archivisti li revisionano e pubblicano anche; i gestori modificano anche direttamente qualsiasi registro, pure pubblicato. Qui crei i membri locali, con nome utente e password. I membri AGT vengono creati al primo accesso AGT, e AGT IAM ne stabilisce nome e ruolo.',
  memberDisplayNameHelp: 'Il nome da Viaggiatore del membro: i suoi registri vengono segnalati con questo nome. 1–42 caratteri, univoco senza distinguere le maiuscole.',
  confirmDeleteMember: 'Eliminare {{name}}? Le sue sessioni terminano. I suoi registri restano, con il loro viaggiatore che riporta. Non si può annullare.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.it,
  ...DISCORD_ADMIN_TRANSLATIONS.it,
  ...CORE_ADMIN_TRANSLATIONS.it,
};

const th: AdminTranslations = {
  backupLogs: 'บันทึกปฏิบัติการ',
  membersIntro: 'สมาชิกเข้าสู่ระบบที่เว็บไซต์สาธารณะ นักเดินทางเขียนบันทึก ผู้เก็บบันทึกยังตรวจทานและเผยแพร่บันทึกด้วย ผู้จัดการยังแก้ไขบันทึกใดก็ได้โดยตรง รวมถึงบันทึกที่เผยแพร่แล้ว คุณสร้างสมาชิกภายในได้ที่นี่ พร้อมชื่อผู้ใช้และรหัสผ่าน สมาชิก AGT จะถูกสร้างเมื่อเข้าสู่ระบบด้วย AGT ครั้งแรก และ AGT IAM เป็นผู้กำหนดชื่อและบทบาท',
  memberDisplayNameHelp: 'ชื่อนักเดินทางของสมาชิก: บันทึกของสมาชิกจะรายงานภายใต้ชื่อนี้ 1–42 อักขระ ไม่ซ้ำกันโดยไม่สนใจตัวพิมพ์เล็กใหญ่',
  confirmDeleteMember: 'ลบ {{name}} หรือไม่ เซสชันของสมาชิกจะสิ้นสุด บันทึกยังคงอยู่พร้อมนักเดินทางผู้รายงาน การดำเนินการนี้ย้อนกลับไม่ได้',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.th,
  ...DISCORD_ADMIN_TRANSLATIONS.th,
  ...CORE_ADMIN_TRANSLATIONS.th,
};

const zh: AdminTranslations = {
  backupLogs: '行动日志',
  membersIntro: '成员在公开网站上登录。旅行者撰写日志；档案员还负责审核和发布日志；管理员还可以直接编辑任何日志，包括已发布的日志。你在这里创建本地成员，并设置用户名和密码。AGT 成员在首次使用 AGT 登录时创建，其名称和角色由 AGT IAM 设定。',
  memberDisplayNameHelp: '该成员的旅行者名称：其日志以此名称报告。1–42 个字符，不区分大小写且必须唯一。',
  confirmDeleteMember: '删除 {{name}}？其会话将结束。其日志会保留，报告旅行者不变。此操作无法撤销。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.zh,
  ...DISCORD_ADMIN_TRANSLATIONS.zh,
  ...CORE_ADMIN_TRANSLATIONS.zh,
};

const hi: AdminTranslations = {
  backupLogs: 'ऑपरेशन लॉग',
  membersIntro: 'सदस्य सार्वजनिक साइट पर साइन इन करते हैं। यात्री लॉग लिखते हैं; अभिलेखपाल उनकी समीक्षा करके उन्हें प्रकाशित भी करते हैं; प्रबंधक किसी भी लॉग को सीधे संपादित भी करते हैं, प्रकाशित लॉग भी। स्थानीय सदस्य आप यहाँ उपयोगकर्ता नाम और पासवर्ड के साथ बनाते हैं। AGT सदस्य अपने पहले AGT साइन इन से बनते हैं, और उनका नाम और भूमिका AGT IAM तय करता है।',
  memberDisplayNameHelp: 'सदस्य का यात्री नाम: उनके लॉग इसी नाम से रिपोर्ट होते हैं। 1–42 वर्ण, अक्षरों के छोटे-बड़े रूप का भेद किए बिना अद्वितीय।',
  confirmDeleteMember: '{{name}} को हटाएँ? उनके सत्र समाप्त हो जाएँगे। उनके लॉग रिपोर्ट करने वाले ट्रैवलर के साथ बने रहेंगे। इसे पूर्ववत नहीं किया जा सकता।',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.hi,
  ...DISCORD_ADMIN_TRANSLATIONS.hi,
  ...CORE_ADMIN_TRANSLATIONS.hi,
};

const ja: AdminTranslations = {
  backupLogs: '作戦ログ',
  membersIntro: 'メンバーは公開サイトでサインインします。トラベラーはログを書き、アーキビストはさらにログをレビューして公開し、マネージャーは公開済みを含むどのログも直接編集できます。ローカルメンバーはここでユーザー名とパスワードを付けて作成します。AGT メンバーは最初の AGT サインインで作成され、名前と役割は AGT IAM が設定します。',
  memberDisplayNameHelp: 'メンバーのトラベラー名：ログはこの名前で報告されます。1～42 文字、大文字と小文字を区別せず一意です。',
  confirmDeleteMember: '{{name}} を削除しますか？セッションは終了します。ログは報告トラベラーとともに残ります。元に戻せません。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.ja,
  ...DISCORD_ADMIN_TRANSLATIONS.ja,
  ...CORE_ADMIN_TRANSLATIONS.ja,
};

export const ADMIN_TRANSLATIONS: Record<Locale, AdminTranslations> = { en, fr, de, es, pt, it, th, zh, hi, ja };

export const getAdminTranslations = (locale: string): AdminTranslations => ADMIN_TRANSLATIONS[locale as Locale] ?? en;
