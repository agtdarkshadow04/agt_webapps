/** The dashboard's strings that are the app's own, in every language. */
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '@agt/agt-sign-in/lib/adminTranslations';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import type { Locale } from '@agt/core/lib/translations';

const en = {
  categories: 'Categories',
  questions: 'Questions',
  quizResults: 'Quiz results',
  membersIntro: 'Members sign in on the public site. Players play and keep a score history. Editors also write questions and edit their own until they are approved. Moderators also review every question and manage the categories. Local members get a username and password here; AGT members are created by their first AGT sign-in, and AGT IAM sets their name and role. A role change, deactivation, password reset or deletion signs the member out.',
  memberDisplayNameHelp: 'Shown on the ranked board. 1–42 characters, unique ignoring case.',
  confirmDeleteMember: 'Delete {{name}}? Their scores and ranked runs go with them. Their questions stay, with the credit they carry. This cannot be undone.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.en,
  ...CORE_ADMIN_TRANSLATIONS.en,
};

export type AdminTranslations = Readonly<Record<keyof typeof en, string>>;

const fr: AdminTranslations = {
  categories: 'Catégories',
  questions: 'Questions',
  quizResults: 'Résultats des quiz',
  membersIntro: 'Les membres se connectent sur le site public. Les joueurs jouent et conservent un historique de leurs scores. Les rédacteurs écrivent aussi des questions et modifient les leurs jusqu’à leur approbation. Les modérateurs examinent aussi toutes les questions et gèrent les catégories. Les membres locaux reçoivent ici un nom d’utilisateur et un mot de passe ; les membres AGT sont créés à leur première connexion AGT, et AGT IAM définit leur nom et leur rôle. Un changement de rôle, une désactivation, une réinitialisation du mot de passe ou une suppression déconnecte le membre.',
  memberDisplayNameHelp: 'Affiché dans le classement. 1 à 42 caractères, unique sans tenir compte de la casse.',
  confirmDeleteMember: 'Supprimer {{name}} ? Ses scores et ses parties classées disparaissent aussi. Ses questions restent, avec la mention d’auteur qu’elles portent. Cette action est irréversible.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.fr,
  ...CORE_ADMIN_TRANSLATIONS.fr,
};

const de: AdminTranslations = {
  categories: 'Kategorien',
  questions: 'Fragen',
  quizResults: 'Quiz-Ergebnisse',
  membersIntro: 'Mitglieder melden sich auf der öffentlichen Website an. Spieler spielen und behalten einen Punkteverlauf. Redakteure schreiben außerdem Fragen und bearbeiten ihre eigenen, bis sie freigegeben sind. Moderatoren prüfen zusätzlich alle Fragen und verwalten die Kategorien. Lokale Mitglieder erhalten hier einen Benutzernamen und ein Passwort; AGT-Mitglieder entstehen bei ihrer ersten AGT-Anmeldung, und AGT IAM legt ihren Namen und ihre Rolle fest. Eine Rollenänderung, Deaktivierung, Passwortzurücksetzung oder Löschung meldet das Mitglied ab.',
  memberDisplayNameHelp: 'Wird in der Rangliste angezeigt. 1–42 Zeichen, eindeutig ohne Beachtung der Groß- und Kleinschreibung.',
  confirmDeleteMember: '{{name}} löschen? Die Ergebnisse und Ranglistenspiele werden mitgelöscht. Die Fragen bleiben mit ihrer Autorenangabe erhalten. Das kann nicht rückgängig gemacht werden.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.de,
  ...CORE_ADMIN_TRANSLATIONS.de,
};

const es: AdminTranslations = {
  categories: 'Categorías',
  questions: 'Preguntas',
  quizResults: 'Resultados de cuestionarios',
  membersIntro: 'Los miembros inician sesión en el sitio público. Los jugadores juegan y guardan un historial de puntuaciones. Los editores también escriben preguntas y editan las suyas hasta que se aprueban. Los moderadores además revisan todas las preguntas y gestionan las categorías. Los miembros locales reciben aquí un nombre de usuario y una contraseña; los miembros AGT se crean en su primer inicio de sesión AGT, y AGT IAM define su nombre y su rol. Un cambio de rol, una desactivación, un restablecimiento de contraseña o una eliminación cierra las sesiones del miembro.',
  memberDisplayNameHelp: 'Se muestra en la clasificación. De 1 a 42 caracteres, único sin distinguir mayúsculas.',
  confirmDeleteMember: '¿Eliminar a {{name}}? Sus puntuaciones y partidas clasificatorias se eliminan también. Sus preguntas se conservan con el crédito que llevan. No se puede deshacer.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.es,
  ...CORE_ADMIN_TRANSLATIONS.es,
};

const pt: AdminTranslations = {
  categories: 'Categorias',
  questions: 'Perguntas',
  quizResults: 'Resultados de quizzes',
  membersIntro: 'Os membros entram no site público. Jogadores jogam e mantêm um histórico de pontuações. Editores também escrevem perguntas e editam as suas até serem aprovadas. Moderadores também revisam todas as perguntas e gerenciam as categorias. Os membros locais recebem aqui um nome de usuário e uma senha; os membros AGT são criados no primeiro login AGT, e o AGT IAM define o nome e a função deles. Uma mudança de função, desativação, redefinição de senha ou exclusão encerra as sessões do membro.',
  memberDisplayNameHelp: 'Exibido na classificação. 1 a 42 caracteres, único sem diferenciar maiúsculas.',
  confirmDeleteMember: 'Excluir {{name}}? As pontuações e partidas ranqueadas também são excluídas. As perguntas permanecem, com o crédito que trazem. Isso não pode ser desfeito.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.pt,
  ...CORE_ADMIN_TRANSLATIONS.pt,
};

const it: AdminTranslations = {
  categories: 'Categorie',
  questions: 'Domande',
  quizResults: 'Risultati dei quiz',
  membersIntro: 'I membri accedono dal sito pubblico. I giocatori giocano e conservano lo storico dei punteggi. I redattori scrivono anche domande e modificano le proprie finché non sono approvate. I moderatori inoltre esaminano tutte le domande e gestiscono le categorie. I membri locali ricevono qui un nome utente e una password; i membri AGT vengono creati al loro primo accesso AGT, e AGT IAM ne imposta nome e ruolo. Un cambio di ruolo, una disattivazione, una reimpostazione della password o un’eliminazione disconnette il membro.',
  memberDisplayNameHelp: 'Mostrato nella classifica. 1–42 caratteri, univoco senza distinguere le maiuscole.',
  confirmDeleteMember: 'Eliminare {{name}}? Anche i suoi punteggi e le sue partite classificate vengono eliminati. Le sue domande restano, con l’autore che riportano. L’operazione è irreversibile.',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.it,
  ...CORE_ADMIN_TRANSLATIONS.it,
};

const th: AdminTranslations = {
  categories: 'หมวดหมู่',
  questions: 'คำถาม',
  quizResults: 'ผลแบบทดสอบ',
  membersIntro: 'สมาชิกลงชื่อเข้าใช้ที่เว็บไซต์สาธารณะ ผู้เล่นเล่นและเก็บประวัติคะแนน ผู้แก้ไขเขียนคำถามและแก้ไขคำถามของตนได้จนกว่าจะได้รับอนุมัติ ผู้ดูแลตรวจสอบคำถามทั้งหมดและจัดการหมวดหมู่ด้วย สมาชิกภายในจะได้รับชื่อผู้ใช้และรหัสผ่านที่นี่ ส่วนสมาชิก AGT ถูกสร้างขึ้นเมื่อลงชื่อเข้าใช้ AGT ครั้งแรก และ AGT IAM กำหนดชื่อและบทบาทของพวกเขา การเปลี่ยนบทบาท ปิดใช้งาน รีเซ็ตรหัสผ่าน หรือลบ จะทำให้สมาชิกออกจากระบบ',
  memberDisplayNameHelp: 'แสดงบนกระดานจัดอันดับ 1–42 อักขระ ไม่ซ้ำกันโดยไม่คำนึงถึงตัวพิมพ์',
  confirmDeleteMember: 'ลบ {{name}} หรือไม่ คะแนนและการเล่นจัดอันดับจะถูกลบไปด้วย คำถามยังคงอยู่พร้อมชื่อผู้เขียนที่ระบุไว้ การกระทำนี้ย้อนกลับไม่ได้',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.th,
  ...CORE_ADMIN_TRANSLATIONS.th,
};

const zh: AdminTranslations = {
  categories: '类别',
  questions: '题目',
  quizResults: '测验成绩',
  membersIntro: '成员在公开网站登录。玩家可以游玩并保留得分记录。编辑还可以编写题目，并在获批前编辑自己的题目。版主还可以审核所有题目并管理类别。本地成员在此获得用户名和密码；AGT 成员在首次 AGT 登录时创建，其名称和角色由 AGT IAM 决定。更改角色、停用、重置密码或删除都会使该成员退出登录。',
  memberDisplayNameHelp: '显示在排行榜上。1–42 个字符，不区分大小写且唯一。',
  confirmDeleteMember: '删除 {{name}}？其分数和排位记录会一并删除。其题目会保留，并保留题目上的署名。此操作无法撤销。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.zh,
  ...CORE_ADMIN_TRANSLATIONS.zh,
};

const hi: AdminTranslations = {
  categories: 'श्रेणियाँ',
  questions: 'प्रश्न',
  quizResults: 'क्विज़ के परिणाम',
  membersIntro: 'सदस्य सार्वजनिक साइट पर साइन इन करते हैं। खिलाड़ी खेलते हैं और स्कोर का इतिहास रखते हैं। संपादक प्रश्न भी लिखते हैं और स्वीकृत होने तक अपने प्रश्न संपादित करते हैं। मॉडरेटर सभी प्रश्नों की समीक्षा भी करते हैं और श्रेणियाँ प्रबंधित करते हैं। स्थानीय सदस्यों को यहाँ उपयोगकर्ता नाम और पासवर्ड मिलता है; AGT सदस्य अपने पहले AGT साइन-इन पर बनते हैं, और AGT IAM उनका नाम और भूमिका तय करता है। भूमिका बदलने, निष्क्रिय करने, पासवर्ड रीसेट करने या हटाने पर सदस्य साइन आउट हो जाता है।',
  memberDisplayNameHelp: 'रैंक बोर्ड पर दिखता है। 1–42 अक्षर, बड़े-छोटे अक्षरों के भेद के बिना अद्वितीय।',
  confirmDeleteMember: '{{name}} को हटाएँ? उनके स्कोर और रैंक वाले खेल भी हट जाएँगे। उनके प्रश्न अपने श्रेय के साथ बने रहेंगे। इसे पूर्ववत नहीं किया जा सकता।',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.hi,
  ...CORE_ADMIN_TRANSLATIONS.hi,
};

const ja: AdminTranslations = {
  categories: 'カテゴリ',
  questions: '問題',
  quizResults: 'クイズの結果',
  membersIntro: 'メンバーは公開サイトでサインインします。プレイヤーは遊んでスコア履歴を残せます。編集者は問題も作成でき、承認されるまで自分の問題を編集できます。モデレーターはすべての問題を審査し、カテゴリーも管理します。ローカルメンバーにはここでユーザー名とパスワードを設定します。AGT メンバーは最初の AGT サインインで作成され、名前とロールは AGT IAM が決めます。ロールの変更、無効化、パスワードの再設定、削除を行うと、そのメンバーはサインアウトされます。',
  memberDisplayNameHelp: 'ランキングに表示されます。1～42 文字、大文字と小文字を区別せず一意。',
  confirmDeleteMember: '{{name}} を削除しますか？スコアとランク戦の記録も削除されます。問題は記載された作者名のまま残ります。この操作は元に戻せません。',
  ...AGT_SIGN_IN_ADMIN_TRANSLATIONS.ja,
  ...CORE_ADMIN_TRANSLATIONS.ja,
};

export const ADMIN_TRANSLATIONS: Record<Locale, AdminTranslations> = { en, fr, de, es, pt, it, th, zh, hi, ja };

export const getAdminTranslations = (locale: string): AdminTranslations => ADMIN_TRANSLATIONS[locale as Locale] ?? en;
