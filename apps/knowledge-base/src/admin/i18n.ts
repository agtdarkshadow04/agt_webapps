/** The dashboard's strings that are the app's own, in every language. */
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '@agt/agt-sign-in/lib/adminTranslations';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import type { Locale } from '@agt/core/lib/translations';

const en = {
  backupArticles: 'Articles',
  backupTags: 'Tags',
  tabData: 'Data',
  statistics: 'Statistics',
  articlesByLevel: 'Articles by security level',
  inventory: 'Article inventory',
  inventoryIntro: 'Every article, at every security level. Editing articles needs a member account: the Admin account cannot sign in to the knowledge base itself.',
  membersIntro: 'Members sign in on the public site and read the articles up to their security level. Editors write articles; Moderators also pin, protect, verify and delete them. You create local members here, with a username and password. AGT members are created by their first AGT sign-in, and AGT IAM sets their name, role and security level.',
  memberDisplayNameHelp: 'Shown with what this member writes. 1–42 characters, unique ignoring case.',
  memberSecurityLevelHelp: 'The member reads and writes articles up to this level. Visitors read level 0.',
  confirmDeleteMember: 'Delete {{name}}? Their sessions end. Their articles stay, with this name. This cannot be undone.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.en,
  ...CORE_ADMIN_TRANSLATIONS.en,
};

export type AdminTranslations = Readonly<Record<keyof typeof en, string>>;

const fr: AdminTranslations = {
  backupArticles: 'Articles',
  backupTags: 'Étiquettes',
  tabData: 'Données',
  statistics: 'Statistiques',
  articlesByLevel: 'Articles par niveau de sécurité',
  inventory: 'Inventaire des articles',
  inventoryIntro: 'Tous les articles, à tous les niveaux de sécurité. Modifier des articles nécessite un compte membre : le compte Admin ne peut pas se connecter à la base de connaissances.',
  membersIntro: 'Les membres se connectent sur le site public et lisent les articles jusqu’à leur niveau de sécurité. Les rédacteurs écrivent des articles ; les modérateurs peuvent aussi les épingler, les protéger, les vérifier et les supprimer. Vous créez ici les membres locaux, avec un nom d’utilisateur et un mot de passe. Les membres AGT sont créés à leur première connexion AGT, et AGT IAM définit leur nom, leur rôle et leur niveau de sécurité.',
  memberDisplayNameHelp: 'Affiché avec ce que ce membre écrit. 1 à 42 caractères, unique sans tenir compte de la casse.',
  memberSecurityLevelHelp: 'Le membre lit et écrit des articles jusqu’à ce niveau. Les visiteurs lisent le niveau 0.',
  confirmDeleteMember: 'Supprimer {{name}} ? Ses sessions prennent fin. Ses articles restent, avec ce nom. Cette action est irréversible.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.fr,
  ...CORE_ADMIN_TRANSLATIONS.fr,
};

const de: AdminTranslations = {
  backupArticles: 'Artikel',
  backupTags: 'Tags',
  tabData: 'Daten',
  statistics: 'Statistik',
  articlesByLevel: 'Artikel nach Sicherheitsstufe',
  inventory: 'Artikelbestand',
  inventoryIntro: 'Alle Artikel jeder Sicherheitsstufe. Zum Bearbeiten von Artikeln ist ein Mitgliedskonto nötig: Das Admin-Konto kann sich nicht bei der Wissensdatenbank selbst anmelden.',
  membersIntro: 'Mitglieder melden sich auf der öffentlichen Website an und lesen die Artikel bis zu ihrer Sicherheitsstufe. Redakteure schreiben Artikel; Moderatoren können sie auch anheften, schützen, prüfen und löschen. Lokale Mitglieder erstellen Sie hier mit Benutzername und Passwort. AGT-Mitglieder entstehen bei ihrer ersten AGT-Anmeldung, und AGT IAM legt Name, Rolle und Sicherheitsstufe fest.',
  memberDisplayNameHelp: 'Wird bei allem angezeigt, was dieses Mitglied schreibt. 1–42 Zeichen, eindeutig ohne Beachtung der Groß- und Kleinschreibung.',
  memberSecurityLevelHelp: 'Das Mitglied liest und schreibt Artikel bis zu dieser Stufe. Besucher lesen Stufe 0.',
  confirmDeleteMember: '{{name}} löschen? Die Sitzungen enden. Die Artikel bleiben mit diesem Namen erhalten. Das kann nicht rückgängig gemacht werden.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.de,
  ...CORE_ADMIN_TRANSLATIONS.de,
};

const es: AdminTranslations = {
  backupArticles: 'Artículos',
  backupTags: 'Etiquetas',
  tabData: 'Datos',
  statistics: 'Estadísticas',
  articlesByLevel: 'Artículos por nivel de seguridad',
  inventory: 'Inventario de artículos',
  inventoryIntro: 'Todos los artículos, de todos los niveles de seguridad. Para editar artículos se necesita una cuenta de miembro: la cuenta Admin no puede iniciar sesión en la base de conocimiento.',
  membersIntro: 'Los miembros inician sesión en el sitio público y leen los artículos hasta su nivel de seguridad. Los editores escriben artículos; los moderadores también los fijan, protegen, verifican y eliminan. Aquí creas miembros locales, con nombre de usuario y contraseña. Los miembros AGT se crean en su primer inicio de sesión AGT, y AGT IAM define su nombre, su rol y su nivel de seguridad.',
  memberDisplayNameHelp: 'Se muestra con lo que escribe este miembro. De 1 a 42 caracteres, único sin distinguir mayúsculas.',
  memberSecurityLevelHelp: 'El miembro lee y escribe artículos hasta este nivel. Los visitantes leen el nivel 0.',
  confirmDeleteMember: '¿Eliminar a {{name}}? Sus sesiones terminan. Sus artículos se conservan con este nombre. No se puede deshacer.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.es,
  ...CORE_ADMIN_TRANSLATIONS.es,
};

const pt: AdminTranslations = {
  backupArticles: 'Artigos',
  backupTags: 'Tags',
  tabData: 'Dados',
  statistics: 'Estatísticas',
  articlesByLevel: 'Artigos por nível de segurança',
  inventory: 'Inventário de artigos',
  inventoryIntro: 'Todos os artigos, de todos os níveis de segurança. Editar artigos exige uma conta de membro: a conta Admin não pode entrar na própria base de conhecimento.',
  membersIntro: 'Os membros entram no site público e leem os artigos até seu nível de segurança. Editores escrevem artigos; moderadores também os fixam, protegem, verificam e excluem. Aqui você cria membros locais, com nome de usuário e senha. Os membros AGT são criados no primeiro acesso AGT, e o AGT IAM define nome, função e nível de segurança.',
  memberDisplayNameHelp: 'Exibido com o que este membro escreve. De 1 a 42 caracteres, único sem diferenciar maiúsculas.',
  memberSecurityLevelHelp: 'O membro lê e escreve artigos até este nível. Visitantes leem o nível 0.',
  confirmDeleteMember: 'Excluir {{name}}? As sessões terminam. Os artigos permanecem com este nome. Isso não pode ser desfeito.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.pt,
  ...CORE_ADMIN_TRANSLATIONS.pt,
};

const it: AdminTranslations = {
  backupArticles: 'Articoli',
  backupTags: 'Tag',
  tabData: 'Dati',
  statistics: 'Statistiche',
  articlesByLevel: 'Articoli per livello di sicurezza',
  inventory: 'Inventario degli articoli',
  inventoryIntro: 'Tutti gli articoli, di ogni livello di sicurezza. Per modificare gli articoli serve un account membro: l’account Admin non può accedere alla knowledge base.',
  membersIntro: 'I membri accedono dal sito pubblico e leggono gli articoli fino al proprio livello di sicurezza. I redattori scrivono articoli; i moderatori possono anche fissarli, proteggerli, verificarli ed eliminarli. Qui crei i membri locali, con nome utente e password. I membri AGT vengono creati al loro primo accesso AGT, e AGT IAM ne imposta nome, ruolo e livello di sicurezza.',
  memberDisplayNameHelp: 'Mostrato con ciò che questo membro scrive. Da 1 a 42 caratteri, univoco senza distinguere le maiuscole.',
  memberSecurityLevelHelp: 'Il membro legge e scrive articoli fino a questo livello. I visitatori leggono il livello 0.',
  confirmDeleteMember: 'Eliminare {{name}}? Le sue sessioni terminano. I suoi articoli restano, con questo nome. L’operazione non può essere annullata.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.it,
  ...CORE_ADMIN_TRANSLATIONS.it,
};

const th: AdminTranslations = {
  backupArticles: 'บทความ',
  backupTags: 'แท็ก',
  tabData: 'ข้อมูล',
  statistics: 'สถิติ',
  articlesByLevel: 'บทความตามระดับความปลอดภัย',
  inventory: 'รายการบทความ',
  inventoryIntro: 'บทความทั้งหมดในทุกระดับความปลอดภัย การแก้ไขบทความต้องใช้บัญชีสมาชิก: บัญชี Admin เข้าสู่ระบบคลังความรู้ไม่ได้',
  membersIntro: 'สมาชิกลงชื่อเข้าใช้ที่เว็บไซต์สาธารณะ และอ่านบทความได้ถึงระดับความปลอดภัยของตน บรรณาธิการเขียนบทความ ส่วนผู้ดูแลเนื้อหาปักหมุด ป้องกัน ตรวจสอบ และลบบทความได้ด้วย คุณสร้างสมาชิกภายในที่นี่ด้วยชื่อผู้ใช้และรหัสผ่าน สมาชิก AGT ถูกสร้างเมื่อลงชื่อเข้าใช้ด้วย AGT ครั้งแรก และ AGT IAM กำหนดชื่อ บทบาท และระดับความปลอดภัย',
  memberDisplayNameHelp: 'แสดงพร้อมสิ่งที่สมาชิกคนนี้เขียน 1–42 อักขระ ไม่ซ้ำกันโดยไม่คำนึงถึงตัวพิมพ์',
  memberSecurityLevelHelp: 'สมาชิกอ่านและเขียนบทความได้ถึงระดับนี้ ผู้เยี่ยมชมอ่านได้ระดับ 0',
  confirmDeleteMember: 'ลบ {{name}} หรือไม่ เซสชันจะสิ้นสุด บทความจะยังอยู่พร้อมชื่อนี้ การกระทำนี้ไม่สามารถย้อนกลับได้',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.th,
  ...CORE_ADMIN_TRANSLATIONS.th,
};

const zh: AdminTranslations = {
  backupArticles: '文章',
  backupTags: '标签',
  tabData: '数据',
  statistics: '统计',
  articlesByLevel: '按安全级别统计的文章',
  inventory: '文章清单',
  inventoryIntro: '所有安全级别的全部文章。编辑文章需要成员账户：Admin 账户无法登录知识库本身。',
  membersIntro: '成员在公开网站登录，可阅读不高于其安全级别的文章。编辑撰写文章；版主还可以置顶、保护、核实和删除文章。您在此处使用用户名和密码创建本地成员。AGT 成员在首次 AGT 登录时创建，其名称、角色和安全级别由 AGT IAM 设定。',
  memberDisplayNameHelp: '与该成员撰写的内容一起显示。1–42 个字符，不区分大小写且唯一。',
  memberSecurityLevelHelp: '该成员可阅读和撰写不高于此级别的文章。访客可阅读 0 级。',
  confirmDeleteMember: '删除 {{name}}？其会话将结束。其文章会保留，并显示此名称。此操作无法撤销。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.zh,
  ...CORE_ADMIN_TRANSLATIONS.zh,
};

const hi: AdminTranslations = {
  backupArticles: 'लेख',
  backupTags: 'टैग',
  tabData: 'डेटा',
  statistics: 'आँकड़े',
  articlesByLevel: 'सुरक्षा स्तर के अनुसार लेख',
  inventory: 'लेख सूची',
  inventoryIntro: 'हर सुरक्षा स्तर के सभी लेख। लेख संपादित करने के लिए सदस्य खाते की ज़रूरत है: Admin खाता नॉलेज बेस में साइन इन नहीं कर सकता।',
  membersIntro: 'सदस्य सार्वजनिक साइट पर साइन इन करते हैं और अपने सुरक्षा स्तर तक के लेख पढ़ते हैं। संपादक लेख लिखते हैं; मॉडरेटर उन्हें पिन, सुरक्षित, सत्यापित और हटा भी सकते हैं। यहाँ आप उपयोगकर्ता नाम और पासवर्ड के साथ स्थानीय सदस्य बनाते हैं। AGT सदस्य अपने पहले AGT साइन-इन पर बनते हैं, और AGT IAM उनका नाम, भूमिका और सुरक्षा स्तर तय करता है।',
  memberDisplayNameHelp: 'इस सदस्य के लिखे हुए के साथ दिखता है। 1–42 अक्षर, बड़े-छोटे अक्षरों की परवाह किए बिना अद्वितीय।',
  memberSecurityLevelHelp: 'सदस्य इस स्तर तक के लेख पढ़ता और लिखता है। आगंतुक स्तर 0 पढ़ते हैं।',
  confirmDeleteMember: '{{name}} को हटाएँ? उनके सत्र समाप्त हो जाएँगे। उनके लेख इस नाम के साथ बने रहेंगे। इसे वापस नहीं किया जा सकता।',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.hi,
  ...CORE_ADMIN_TRANSLATIONS.hi,
};

const ja: AdminTranslations = {
  backupArticles: '記事',
  backupTags: 'タグ',
  tabData: 'データ',
  statistics: '統計',
  articlesByLevel: 'セキュリティレベル別の記事',
  inventory: '記事一覧',
  inventoryIntro: 'すべてのセキュリティレベルの全記事です。記事の編集にはメンバーアカウントが必要です。Admin アカウントはナレッジベース自体にはサインインできません。',
  membersIntro: 'メンバーは公開サイトでサインインし、自分のセキュリティレベルまでの記事を読めます。編集者は記事を書き、モデレーターは記事の固定、保護、確認、削除もできます。ここでは、ユーザー名とパスワードでローカルメンバーを作成します。AGT メンバーは最初の AGT サインイン時に作成され、名前、役割、セキュリティレベルは AGT IAM が設定します。',
  memberDisplayNameHelp: 'このメンバーが書いたものとともに表示されます。1～42 文字で、大文字と小文字を区別せずに一意である必要があります。',
  memberSecurityLevelHelp: 'このメンバーは、このレベルまでの記事を読み書きできます。訪問者が読めるのはレベル 0 です。',
  confirmDeleteMember: '{{name}} を削除しますか？セッションは終了します。記事はこの名前とともに残ります。元に戻せません。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.ja,
  ...CORE_ADMIN_TRANSLATIONS.ja,
};

export const ADMIN_TRANSLATIONS: Record<Locale, AdminTranslations> = { en, fr, de, es, pt, it, th, zh, hi, ja };

export const getAdminTranslations = (locale: string): AdminTranslations => ADMIN_TRANSLATIONS[locale as Locale] ?? en;
