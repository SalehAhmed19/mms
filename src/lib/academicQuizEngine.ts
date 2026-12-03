export type QuizSubjectId =
  | 'ALL'
  | 'MATH'
  | 'PHYSICS'
  | 'CHEMISTRY'
  | 'BIOLOGY'
  | 'ICT'
  | 'ENGLISH'
  | 'GK';

export interface QuizSubjectMeta {
  id: QuizSubjectId;
  labelBn: string;
  labelEn: string;
  accentHex: string;
}

export interface AcademicQuizQuestion {
  id: string;
  subject: Exclude<QuizSubjectId, 'ALL'>;
  questionBn: string;
  questionEn: string;
  optionsBn: [string, string, string, string];
  optionsEn: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  factBn: string;
  factEn: string;
}

export interface QuizLeaderboardEntry {
  entryId: string;
  playerName: string;
  className?: string;
  subject: QuizSubjectId;
  score: number;
  correctCount: number;
  totalQuestions: number;
  maxStreak: number;
  createdAt: string;
}

export const QUIZ_ROUND_LENGTH = 6;
export const QUIZ_QUESTION_SECONDS = 15;
export const QUIZ_MAX_POINTS_PER_QUESTION = 180;

export const QUIZ_SUBJECTS: QuizSubjectMeta[] = [
  { id: 'ALL', labelBn: 'সব বিষয় মিক্স', labelEn: 'All Subjects', accentHex: '#4F46E5' },
  { id: 'MATH', labelBn: 'গণিত', labelEn: 'Math', accentHex: '#FF5A36' },
  { id: 'PHYSICS', labelBn: 'পদার্থবিজ্ঞান', labelEn: 'Physics', accentHex: '#0EA5E9' },
  { id: 'CHEMISTRY', labelBn: 'রসায়ন', labelEn: 'Chemistry', accentHex: '#10B981' },
  { id: 'BIOLOGY', labelBn: 'জীববিজ্ঞান', labelEn: 'Biology', accentHex: '#059669' },
  { id: 'ICT', labelBn: 'আইসিটি', labelEn: 'ICT', accentHex: '#8B5CF6' },
  { id: 'ENGLISH', labelBn: 'ইংরেজি', labelEn: 'English', accentHex: '#EC4899' },
  { id: 'GK', labelBn: 'সাধারণ জ্ঞান', labelEn: 'General Knowledge', accentHex: '#F59E0B' },
];

export const VALID_QUIZ_SUBJECT_IDS: ReadonlySet<string> = new Set(QUIZ_SUBJECTS.map((s) => s.id));

export const ACADEMIC_QUESTION_BANK: AcademicQuizQuestion[] = [
  // MATHEMATICS (6 questions)
  {
    id: 'math-1',
    subject: 'MATH',
    questionBn: 'ত্রিভুজের তিনটি কোণের সমষ্টি কত ডিগ্রি?',
    questionEn: 'What is the sum of the three interior angles of a triangle?',
    optionsBn: ['৯০°', '১৮০°', '২৭০°', '৩৬০°'],
    optionsEn: ['90°', '180°', '270°', '360°'],
    correctIndex: 1,
    factBn: 'যেকোনো সমতল ত্রিভুজের তিনটি কোণের যোগফল সর্বদা ১৮০° হয়।',
    factEn: 'The interior angles of every Euclidean triangle always sum to 180°.',
  },
  {
    id: 'math-2',
    subject: 'MATH',
    questionBn: 'সবচেয়ে ছোট মৌলিক সংখ্যা (Prime Number) কোনটি?',
    questionEn: 'Which is the smallest prime number?',
    optionsBn: ['০', '১', '২', '৩'],
    optionsEn: ['0', '1', '2', '3'],
    correctIndex: 2,
    factBn: '২ হলো একমাত্র জোড় মৌলিক সংখ্যা এবং সবচেয়ে ছোট মৌলিক সংখ্যা!',
    factEn: '2 is both the smallest prime number and the only even prime number!',
  },
  {
    id: 'math-3',
    subject: 'MATH',
    questionBn: 'যদি 3x + 5 = 20 হয়, তবে x এর মান কত?',
    questionEn: 'If 3x + 5 = 20, what is the value of x?',
    optionsBn: ['৩', '৪', '৫', '৬'],
    optionsEn: ['3', '4', '5', '6'],
    correctIndex: 2,
    factBn: '3x = 20 - 5 = 15, তাই x = 15 ÷ 3 = 5।',
    factEn: '3x = 20 - 5 = 15, so x = 15 ÷ 3 = 5.',
  },
  {
    id: 'math-4',
    subject: 'MATH',
    questionBn: 'π (পাই)-এর আসন্ন মান নিচের কোনটি?',
    questionEn: 'Which is the standard approximate value of π (Pi)?',
    optionsBn: ['২.১৪', '৩.১৪১৬', '৩.৪১৬', '৪.১৪'],
    optionsEn: ['2.14', '3.1416', '3.416', '4.14'],
    correctIndex: 1,
    factBn: 'বৃত্তের পরিধি ও ব্যাসের অনুপাতকে π বলে, যার মান প্রায় ৩.১৪১৬।',
    factEn: 'Pi is the ratio of a circle’s circumference to its diameter (~3.1416).',
  },
  {
    id: 'math-5',
    subject: 'MATH',
    questionBn: '১২² (১২ এর বর্গ) কত?',
    questionEn: 'What is 12² (12 squared)?',
    optionsBn: ['১২৪', '১৩২', '১৪৪', '১৫৬'],
    optionsEn: ['124', '132', '144', '156'],
    correctIndex: 2,
    factBn: '১২ × ১২ = ১৪৪, যাকে এক গ্রস (1 Gross) ও বলা হয়!',
    factEn: '12 × 12 = 144, also known as one gross!',
  },
  {
    id: 'math-6',
    subject: 'MATH',
    questionBn: 'sin 30° এর মান কত?',
    questionEn: 'What is the value of sin 30°?',
    optionsBn: ['১/২', '√৩/২', '১', '০'],
    optionsEn: ['1/2', '√3/2', '1', '0'],
    correctIndex: 0,
    factBn: 'ত্রিকোণমিতিতে sin 30° = 1/2 (০.৫)।',
    factEn: 'In trigonometry, sin 30° equals 1/2 (0.5).',
  },

  // PHYSICS (6 questions)
  {
    id: 'phy-1',
    subject: 'PHYSICS',
    questionBn: 'বলের (Force) আন্তর্জাতিক একক (SI Unit) কী?',
    questionEn: 'What is the SI unit of Force?',
    optionsBn: ['জুল (Joule)', 'নিউটন (Newton)', 'ওয়াট (Watt)', 'প্যাসকেল (Pascal)'],
    optionsEn: ['Joule', 'Newton', 'Watt', 'Pascal'],
    correctIndex: 1,
    factBn: 'স্যার আইজ্যাক নিউটনের সম্মানে বলের একক নিউটন (N) রাখা হয়েছে।',
    factEn: 'Force is measured in Newtons (N), named after Sir Isaac Newton.',
  },
  {
    id: 'phy-2',
    subject: 'PHYSICS',
    questionBn: 'শূন্য মাধ্যমে আলোর বেগ প্রায় কত?',
    questionEn: 'What is the approximate speed of light in a vacuum?',
    optionsBn: ['৩ × ১০⁵ মি/সে', '৩ × ১০⁸ মি/সে', '৩ × ১০⁶ মি/সে', '৩ × ১০¹⁰ মি/সে'],
    optionsEn: ['3 × 10⁵ m/s', '3 × 10⁸ m/s', '3 × 10⁶ m/s', '3 × 10¹⁰ m/s'],
    correctIndex: 1,
    factBn: 'আলো প্রতি সেকেন্ডে প্রায় ৩ লক্ষ কিলোমিটার (৩ × ১০⁸ মি/সে) পথ অতিক্রম করে!',
    factEn: 'Light travels about 300,000 km every single second (3 × 10⁸ m/s)!',
  },
  {
    id: 'phy-3',
    subject: 'PHYSICS',
    questionBn: 'ওহমের সূত্র (Ohm’s Law) অনুযায়ী বিভব পার্থক্য V সমান কী?',
    questionEn: 'According to Ohm’s Law, voltage V equals:',
    optionsBn: ['I / R', 'I × R', 'R / I', 'I + R'],
    optionsEn: ['I / R', 'I × R', 'R / I', 'I + R'],
    correctIndex: 1,
    factBn: 'স্থির তাপমাত্রায় V = IR, যেখানে I হলো তড়িৎ প্রবাহ এবং R হলো রোধ।',
    factEn: 'At constant temperature, V = I × R (Current times Resistance).',
  },
  {
    id: 'phy-4',
    subject: 'PHYSICS',
    questionBn: 'কোন মাধ্যম দিয়ে শব্দ সবচেয়ে দ্রুত চলাচল করে?',
    questionEn: 'Through which medium does sound travel the fastest?',
    optionsBn: ['শূন্য মাধ্যম', 'বাতাস', 'পানি', 'কঠিন পদার্থ (ইস্পাত)'],
    optionsEn: ['Vacuum', 'Air', 'Water', 'Solid (Steel)'],
    correctIndex: 3,
    factBn: 'কঠিন পদার্থে অণুগুলো খুব কাছাকাছি থাকায় শব্দ সবচেয়ে দ্রুত চলে।',
    factEn: 'Tightly packed particles in solids transmit sound waves much faster.',
  },
  {
    id: 'phy-5',
    subject: 'PHYSICS',
    questionBn: 'পৃথিবী পৃষ্ঠে অভিকর্ষজ ত্বরণ (g)-এর আদর্শ মান কত?',
    questionEn: 'What is the standard acceleration due to gravity (g) on Earth?',
    optionsBn: ['৮.৯ মি/সে²', '৯.৮ মি/সে²', '১০.৮ মি/সে²', '৭.৫ মি/সে²'],
    optionsEn: ['8.9 m/s²', '9.8 m/s²', '10.8 m/s²', '7.5 m/s²'],
    correctIndex: 1,
    factBn: 'ভূপৃষ্ঠে অভিকর্ষজ ত্বরণের আদর্শ মান ৯.৮ মি/সে²।',
    factEn: 'Standard Earth surface gravity is approximately 9.8 m/s².',
  },
  {
    id: 'phy-6',
    subject: 'PHYSICS',
    questionBn: 'কাজের (Work) এবং শক্তির (Energy) SI একক কোনটি?',
    questionEn: 'What is the SI unit of both Work and Energy?',
    optionsBn: ['অ্যাম্পিয়ার', 'জুল (Joule)', 'ভোল্ট', 'হার্টজ'],
    optionsEn: ['Ampere', 'Joule', 'Volt', 'Hertz'],
    correctIndex: 1,
    factBn: '১ নিউটন বল প্রয়োগে ১ মিটার সরণ ঘটলে কাজের পরিমাণ ১ জুল হয়।',
    factEn: 'Applying 1 Newton over 1 meter performs 1 Joule of work.',
  },

  // CHEMISTRY (6 questions)
  {
    id: 'chem-1',
    subject: 'CHEMISTRY',
    questionBn: 'বিশুদ্ধ পানির pH মান কত?',
    questionEn: 'What is the pH value of pure neutral water?',
    optionsBn: ['৩', '৫', '৭', '১৪'],
    optionsEn: ['3', '5', '7', '14'],
    correctIndex: 2,
    factBn: 'pH = ৭ মানে নিরপেক্ষ; ৭ এর কম এসিড এবং ৭ এর বেশি ক্ষার।',
    factEn: 'pH 7 is neutral; below 7 is acidic and above 7 is alkaline.',
  },
  {
    id: 'chem-2',
    subject: 'CHEMISTRY',
    questionBn: 'খাবার লবণের রাসায়নিক সংকেত কোনটি?',
    questionEn: 'What is the chemical formula of common table salt?',
    optionsBn: ['H₂O', 'NaCl', 'CO₂', 'HCl'],
    optionsEn: ['H₂O', 'NaCl', 'CO₂', 'HCl'],
    correctIndex: 1,
    factBn: 'সোডিয়াম (Na) ও ক্লোরিন (Cl) মিলে সোডিয়াম ক্লোরাইড (NaCl) তৈরি করে।',
    factEn: 'Table salt is Sodium Chloride (NaCl).',
  },
  {
    id: 'chem-3',
    subject: 'CHEMISTRY',
    questionBn: 'পর্যায় সারণিতে অক্সিজেনের পারমাণবিক সংখ্যা কত?',
    questionEn: 'What is the atomic number of Oxygen on the Periodic Table?',
    optionsBn: ['৬', '৭', '৮', '১৬'],
    optionsEn: ['6', '7', '8', '16'],
    correctIndex: 2,
    factBn: 'অক্সিজেনের নিউক্লিয়াসে ৮টি প্রোটন থাকে, তাই এর পারমাণবিক সংখ্যা ৮।',
    factEn: 'Oxygen has 8 protons in its nucleus, giving it atomic number 8.',
  },
  {
    id: 'chem-4',
    subject: 'CHEMISTRY',
    questionBn: 'সোনার (Gold) রাসায়নিক প্রতীক কী?',
    questionEn: 'What is the chemical symbol for Gold?',
    optionsBn: ['Gd', 'Ag', 'Au', 'Go'],
    optionsEn: ['Gd', 'Ag', 'Au', 'Go'],
    correctIndex: 2,
    factBn: 'ল্যাটিন শব্দ "Aurum" থেকে সোনার প্রতীক Au এসেছে!',
    factEn: 'Gold’s symbol Au comes from the Latin word "Aurum".',
  },
  {
    id: 'chem-5',
    subject: 'CHEMISTRY',
    questionBn: 'বায়ুমণ্ডলে সবচেয়ে বেশি পরিমাণে কোন গ্যাস থাকে?',
    questionEn: 'Which gas makes up the largest percentage of Earth’s atmosphere?',
    optionsBn: ['অক্সিজেন', 'নাইট্রোজেন', 'কার্বন ডাই-অক্সাইড', 'হাইড্রোজেন'],
    optionsEn: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Hydrogen'],
    correctIndex: 1,
    factBn: 'পৃথিবীর বায়ুমণ্ডলের প্রায় ৭৮% হলো নাইট্রোজেন এবং ২১% অক্সিজেন।',
    factEn: 'Earth’s atmosphere is roughly 78% Nitrogen and 21% Oxygen.',
  },
  {
    id: 'chem-6',
    subject: 'CHEMISTRY',
    questionBn: 'পরমাণুর কেন্দ্র (নিউক্লিয়াস)-এ কোন দুটি কণিকা থাকে?',
    questionEn: 'Which two particles are found inside an atom’s nucleus?',
    optionsBn: ['ইলেকট্রন ও প্রোটন', 'প্রোটন ও নিউট্রন', 'ইলেকট্রন ও নিউট্রন', 'শুধু ইলেকট্রন'],
    optionsEn: ['Electrons & Protons', 'Protons & Neutrons', 'Electrons & Neutrons', 'Only Electrons'],
    correctIndex: 1,
    factBn: 'প্রোটন ও নিউট্রন নিউক্লিয়াসে থাকে, আর ইলেকট্রন চারপাশে ঘোরে।',
    factEn: 'Protons and neutrons form the nucleus while electrons orbit outside.',
  },

  // BIOLOGY (6 questions)
  {
    id: 'bio-1',
    subject: 'BIOLOGY',
    questionBn: 'জীবকোষের "পাওয়ার হাউস" বা শক্তিঘর বলা হয় কাকে?',
    questionEn: 'Which organelle is known as the powerhouse of the cell?',
    optionsBn: ['নিউক্লিয়াস', 'মাইটোকন্ড্রিয়া', 'রাইবোজোম', 'গলগি বডি'],
    optionsEn: ['Nucleus', 'Mitochondria', 'Ribosome', 'Golgi Body'],
    correctIndex: 1,
    factBn: 'মাইটোকন্ড্রিয়া কোষের জন্য ATP আকারে শক্তি উৎপাদন করে।',
    factEn: 'Mitochondria generate ATP energy to power cellular activities.',
  },
  {
    id: 'bio-2',
    subject: 'BIOLOGY',
    questionBn: 'উদ্ভিদ কোন প্রক্রিয়ায় সূর্যালোক ব্যবহার করে খাদ্য তৈরি করে?',
    questionEn: 'By which process do green plants make food using sunlight?',
    optionsBn: ['শ্বসন', 'সালোকসংশ্লেষণ', 'প্রস্বেদন', 'অভিস্রবণ'],
    optionsEn: ['Respiration', 'Photosynthesis', 'Transpiration', 'Osmosis'],
    correctIndex: 1,
    factBn: 'ক্লোরোফিল ও সূর্যালোকের সাহায্যে সালোকসংশ্লেষণে গ্লুকোজ ও অক্সিজেন তৈরি হয়।',
    factEn: 'Photosynthesis turns sunlight, water, and CO₂ into glucose and oxygen.',
  },
  {
    id: 'bio-3',
    subject: 'BIOLOGY',
    questionBn: 'মানুষের হৃৎপিণ্ডে মোট কয়টি প্রকোষ্ঠ (Chamber) থাকে?',
    questionEn: 'How many chambers does the human heart have?',
    optionsBn: ['২টি', '৩টি', '৪টি', '৫টি'],
    optionsEn: ['2', '3', '4', '5'],
    correctIndex: 2,
    factBn: 'মানব হৃৎপিণ্ডে ২টি অলিন্দ (Atria) এবং ২টি নিলয় (Ventricles) — মোট ৪টি প্রকোষ্ঠ।',
    factEn: 'The human heart has 4 chambers: two atria and two ventricles.',
  },
  {
    id: 'bio-4',
    subject: 'BIOLOGY',
    questionBn: 'রক্তের কোন কণিকা শরীরে অক্সিজেন পরিবহন করে?',
    questionEn: 'Which blood cells carry oxygen throughout the body?',
    optionsBn: ['শ্বেত রক্তকণিকা', 'লোহিত রক্তকণিকা', 'অণুচক্রিকা', 'প্লাজমা'],
    optionsEn: ['White Blood Cells', 'Red Blood Cells', 'Platelets', 'Plasma'],
    correctIndex: 1,
    factBn: 'লোহিত রক্তকণিকার হিমোগ্লোবিন ফুসফুস থেকে অক্সিজেন বহন করে।',
    factEn: 'Hemoglobin in red blood cells binds and transports oxygen.',
  },
  {
    id: 'bio-5',
    subject: 'BIOLOGY',
    questionBn: 'বংশগতির প্রধান বাহক কোনটি?',
    questionEn: 'Which molecule carries genetic hereditary instructions?',
    optionsBn: ['DNA', 'লিপিড', 'গ্লুকোজ', 'স্টার্চ'],
    optionsEn: ['DNA', 'Lipid', 'Glucose', 'Starch'],
    correctIndex: 0,
    factBn: 'DNA (Deoxyribonucleic Acid) জীবের বংশগত বৈশিষ্ট্য বহন করে।',
    factEn: 'DNA encodes the genetic blueprint passed across generations.',
  },
  {
    id: 'bio-6',
    subject: 'BIOLOGY',
    questionBn: 'প্রাপ্তবয়স্ক মানুষের শরীরে মোট কয়টি হাড় থাকে?',
    questionEn: 'How many bones are in an adult human skeleton?',
    optionsBn: ['১৮৬টি', '২০৬টি', '২৫০টি', '৩০০টি'],
    optionsEn: ['186', '206', '250', '300'],
    correctIndex: 1,
    factBn: 'জন্মের সময় প্রায় ২৭০টি হাড় থাকলেও বড় হওয়ার সাথে সাথে ২০৬টিতে মিলিত হয়।',
    factEn: 'Adults have 206 bones after several infant bones naturally fuse.',
  },

  // ICT (6 questions)
  {
    id: 'ict-1',
    subject: 'ICT',
    questionBn: 'বাইনারি (Binary) সংখ্যা পদ্ধতির ভিত্তি (Base) কত?',
    questionEn: 'What is the base of the Binary number system?',
    optionsBn: ['২', '৮', '১০', '১৬'],
    optionsEn: ['2', '8', '10', '16'],
    correctIndex: 0,
    factBn: 'কম্পিউটার শুধু ০ এবং ১ — এই দুটি অঙ্ক (Base 2) বোঝে!',
    factEn: 'Computers operate in Base 2 using only digits 0 and 1.',
  },
  {
    id: 'ict-2',
    subject: 'ICT',
    questionBn: 'দশমিক সংখ্যা 10-এর বাইনারি মান কত?',
    questionEn: 'What is the binary equivalent of decimal number 10?',
    optionsBn: ['1001', '1010', '1100', '1110'],
    optionsEn: ['1001', '1010', '1100', '1110'],
    correctIndex: 1,
    factBn: '8 + 0 + 2 + 0 = 10, তাই বাইনারিতে 1010।',
    factEn: '1×8 + 0×4 + 1×2 + 0×1 = 10, which is 1010 in binary!',
  },
  {
    id: 'ict-3',
    subject: 'ICT',
    questionBn: 'কোন লজিক গেটে দুটো ইনপুটই 1 হলে তবেই আউটপুট 1 হয়?',
    questionEn: 'Which logic gate outputs 1 ONLY when both inputs are 1?',
    optionsBn: ['OR Gate', 'AND Gate', 'NOT Gate', 'NOR Gate'],
    optionsEn: ['OR Gate', 'AND Gate', 'NOT Gate', 'NOR Gate'],
    correctIndex: 1,
    factBn: 'AND গেট হলো যৌক্তিক গুণ (A · B) — দুটোই 1 হলে তবেই 1!',
    factEn: 'An AND gate performs logical multiplication (A · B).',
  },
  {
    id: 'ict-4',
    subject: 'ICT',
    questionBn: 'HTML-এর পূর্ণরূপ কী?',
    questionEn: 'What does HTML stand for?',
    optionsBn: [
      'Hyper Text Markup Language',
      'High Tech Machine Logic',
      'Hyper Transfer Mail Link',
      'Home Tool Markup Line',
    ],
    optionsEn: [
      'Hyper Text Markup Language',
      'High Tech Machine Logic',
      'Hyper Transfer Mail Link',
      'Home Tool Markup Line',
    ],
    correctIndex: 0,
    factBn: 'ওয়েব পেজের কাঠামো তৈরি করতে Hyper Text Markup Language ব্যবহৃত হয়।',
    factEn: 'HTML (Hyper Text Markup Language) structures every web page.',
  },
  {
    id: 'ict-5',
    subject: 'ICT',
    questionBn: '১ বাইট (1 Byte) সমান কত বিট (Bits)?',
    questionEn: 'How many bits make up 1 Byte?',
    optionsBn: ['৪ বিট', '৮ বিট', '১৬ বিট', '৩২ বিট'],
    optionsEn: ['4 bits', '8 bits', '16 bits', '32 bits'],
    correctIndex: 1,
    factBn: '৮টি বিট মিলে ১ বাইট তৈরি হয় (আর ৪ বিটকে ১ নিবল বলে)।',
    factEn: '8 bits equal 1 Byte (and 4 bits equal 1 Nibble).',
  },
  {
    id: 'ict-6',
    subject: 'ICT',
    questionBn: 'কম্পিউটারের "মস্তিষ্ক" বলা হয় কোন অংশকে?',
    questionEn: 'Which component is called the "brain" of a computer?',
    optionsBn: ['RAM', 'CPU', 'Monitor', 'Router'],
    optionsEn: ['RAM', 'CPU', 'Monitor', 'Router'],
    correctIndex: 1,
    factBn: 'CPU (Central Processing Unit) সব গাণিতিক ও যৌক্তিক নির্দেশ সম্পাদন করে।',
    factEn: 'The CPU executes all instructions and calculations.',
  },

  // ENGLISH (6 questions)
  {
    id: 'eng-1',
    subject: 'ENGLISH',
    questionBn: '"She ___ to school every day." — শূন্যস্থানে সঠিক Verb কোনটি?',
    questionEn: 'Choose the correct verb: "She ___ to school every day."',
    optionsBn: ['go', 'goes', 'going', 'gone'],
    optionsEn: ['go', 'goes', 'going', 'gone'],
    correctIndex: 1,
    factBn: 'Present Indefinite Tense-এ Third Person Singular (She) এর পর "goes" বসে।',
    factEn: 'Third-person singular subjects take "-es" in Present Simple: "goes".',
  },
  {
    id: 'eng-2',
    subject: 'ENGLISH',
    questionBn: '"Rapid" শব্দের সমার্থক শব্দ (Synonym) কোনটি?',
    questionEn: 'Which word is a synonym of "Rapid"?',
    optionsBn: ['Slow', 'Fast', 'Quiet', 'Heavy'],
    optionsEn: ['Slow', 'Fast', 'Quiet', 'Heavy'],
    correctIndex: 1,
    factBn: '"Rapid" অর্থ দ্রুত, তাই এর সঠিক Synonym হলো "Fast"।',
    factEn: '"Rapid" means happening very quickly — synonymous with "Fast".',
  },
  {
    id: 'eng-3',
    subject: 'ENGLISH',
    questionBn: 'কোন বানানটি সম্পূর্ণ সঠিক?',
    questionEn: 'Which spelling is completely correct?',
    optionsBn: ['Achievment', 'Achievement', 'Acheivement', 'Achivement'],
    optionsEn: ['Achievment', 'Achievement', 'Acheivement', 'Achivement'],
    correctIndex: 1,
    factBn: '"I before E except after C" — তাই সঠিক বানান Achievement!',
    factEn: 'Remember "I before E": A-c-h-i-e-v-e-m-e-n-t.',
  },
  {
    id: 'eng-4',
    subject: 'ENGLISH',
    questionBn: '"He is good ___ Mathematics." — সঠিক Preposition কোনটি?',
    questionEn: 'Fill in the blank: "He is good ___ Mathematics."',
    optionsBn: ['in', 'at', 'on', 'with'],
    optionsEn: ['in', 'at', 'on', 'with'],
    correctIndex: 1,
    factBn: 'কোনো বিষয়ে দক্ষতা বোঝাতে "good at" ব্যবহৃত হয়।',
    factEn: 'Use "good at" when describing skill in a subject or activity.',
  },
  {
    id: 'eng-5',
    subject: 'ENGLISH',
    questionBn: '"Child" শব্দের বহুবচন (Plural) কোনটি?',
    questionEn: 'What is the plural form of "Child"?',
    optionsBn: ['Childs', 'Childes', 'Children', 'Childrens'],
    optionsEn: ['Childs', 'Childes', 'Children', 'Childrens'],
    correctIndex: 2,
    factBn: '"Child" একটি Irregular Noun, এর Plural হলো "Children"।',
    factEn: '"Children" is the irregular plural form of "Child".',
  },
  {
    id: 'eng-6',
    subject: 'ENGLISH',
    questionBn: '"Honesty is the best policy." — এখানে "Honesty" কোন প্রকারের Noun?',
    questionEn: 'In "Honesty is the best policy", what kind of noun is "Honesty"?',
    optionsBn: ['Proper Noun', 'Common Noun', 'Abstract Noun', 'Material Noun'],
    optionsEn: ['Proper Noun', 'Common Noun', 'Abstract Noun', 'Material Noun'],
    correctIndex: 2,
    factBn: 'যে গুণ বা ভাব ছোঁয়া যায় না কিন্তু অনুভব করা যায় তা Abstract Noun।',
    factEn: 'Qualities and concepts like honesty are Abstract Nouns.',
  },

  // GENERAL KNOWLEDGE (6 questions)
  {
    id: 'gk-1',
    subject: 'GK',
    questionBn: 'বাংলাদেশের জাতীয় স্মৃতিসৌধ কোথায় অবস্থিত?',
    questionEn: 'Where is the National Martyrs’ Memorial of Bangladesh located?',
    optionsBn: ['সাভার', 'গাজীপুর', 'চট্টগ্রাম', 'সিলেট'],
    optionsEn: ['Savar', 'Gazipur', 'Chattogram', 'Sylhet'],
    correctIndex: 0,
    factBn: 'ঢাকার সাভারে অবস্থিত জাতীয় স্মৃতিসৌধের স্থপতি সৈয়দ মাইনুল হোসেন।',
    factEn: 'Designed by Syed Mainul Hossain, it stands in Savar, near Dhaka.',
  },
  {
    id: 'gk-2',
    subject: 'GK',
    questionBn: 'সৌরজগতের সবচেয়ে বড় গ্রহ কোনটি?',
    questionEn: 'Which is the largest planet in our Solar System?',
    optionsBn: ['মঙ্গল (Mars)', 'শনি (Saturn)', 'বৃহস্পতি (Jupiter)', 'পৃথিবী (Earth)'],
    optionsEn: ['Mars', 'Saturn', 'Jupiter', 'Earth'],
    correctIndex: 2,
    factBn: 'বৃহস্পতি এত বড় যে এর ভেতরে ১,৩০০টির বেশি পৃথিবী অনায়াসে এঁটে যাবে!',
    factEn: 'Jupiter is so huge that over 1,300 Earths could fit inside it!',
  },
  {
    id: 'gk-3',
    subject: 'GK',
    questionBn: 'আন্তর্জাতিক মাতৃভাষা দিবস কবে পালিত হয়?',
    questionEn: 'When is International Mother Language Day celebrated?',
    optionsBn: ['১৬ ডিসেম্বর', '২৬ মার্চ', '২১ ফেব্রুয়ারি', '১৪ এপ্রিল'],
    optionsEn: ['16 December', '26 March', '21 February', '14 April'],
    correctIndex: 2,
    factBn: '১৯৫২ সালের ভাষা আন্দোলনের স্মরণে বিশ্বজুড়ে ২১ ফেব্রুয়ারি পালিত হয়।',
    factEn: 'UNESCO proclaimed 21 February in honor of the 1952 Language Movement.',
  },
  {
    id: 'gk-4',
    subject: 'GK',
    questionBn: 'পৃথিবীর বৃহত্তম ম্যানগ্রোভ বন কোনটি?',
    questionEn: 'Which is the largest mangrove forest in the world?',
    optionsBn: ['আমাজন', 'সুন্দরবন', 'লাউয়াছড়া', 'ব্ল্যাক ফরেস্ট'],
    optionsEn: ['Amazon', 'Sundarbans', 'Lawachara', 'Black Forest'],
    correctIndex: 1,
    factBn: 'রয়েল বেঙ্গল টাইগারের আবাসস্থল সুন্দরবন বিশ্বের বৃহত্তম ম্যানগ্রোভ বন।',
    factEn: 'The Sundarbans is Earth’s largest mangrove forest and home to the Royal Bengal Tiger.',
  },
  {
    id: 'gk-5',
    subject: 'GK',
    questionBn: 'কোন গ্রহকে "লাল গ্রহ" (Red Planet) বলা হয়?',
    questionEn: 'Which planet is famously known as the "Red Planet"?',
    optionsBn: ['শুক্র (Venus)', 'মঙ্গল (Mars)', 'বুধ (Mercury)', 'নেপচুন (Neptune)'],
    optionsEn: ['Venus', 'Mars', 'Mercury', 'Neptune'],
    correctIndex: 1,
    factBn: 'মঙ্গল গ্রহের মাটিতে আয়রন অক্সাইড বেশি থাকায় এটি লালচে দেখায়।',
    factEn: 'Iron oxide dust across Mars’s surface gives it its signature red glow.',
  },
  {
    id: 'gk-6',
    subject: 'GK',
    questionBn: 'পৃথিবীর সর্বোচ্চ পর্বতশৃঙ্গের নাম কী?',
    questionEn: 'What is the highest mountain peak on Earth?',
    optionsBn: ['কে-টু (K2)', 'মাউন্ট এভারেস্ট', 'কাঞ্চনজঙ্ঘা', 'কিলিমাঞ্জারো'],
    optionsEn: ['K2', 'Mount Everest', 'Kangchenjunga', 'Kilimanjaro'],
    correctIndex: 1,
    factBn: 'মাউন্ট এভারেস্টের উচ্চতা সমুদ্রপৃষ্ঠ থেকে ৮,৮৪৮.৮৬ মিটার।',
    factEn: 'Mount Everest rises 8,848.86 meters above sea level.',
  },
];

export function selectQuizQuestions(
  subject: QuizSubjectId,
  count: number = QUIZ_ROUND_LENGTH,
  rng: () => number = Math.random
): AcademicQuizQuestion[] {
  const pool =
    subject === 'ALL'
      ? [...ACADEMIC_QUESTION_BANK]
      : ACADEMIC_QUESTION_BANK.filter((q) => q.subject === subject);

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export function calculateQuestionScore(
  isCorrect: boolean,
  secondsLeft: number,
  nextStreak: number
): number {
  if (!isCorrect) return 0;
  const clampedSec = Math.max(0, Math.min(QUIZ_QUESTION_SECONDS, secondsLeft));
  const speedBonus = Math.round((clampedSec / QUIZ_QUESTION_SECONDS) * 50);
  const streakBonus = Math.min(30, Math.max(0, (nextStreak - 1) * 10));
  return Math.min(QUIZ_MAX_POINTS_PER_QUESTION, 100 + speedBonus + streakBonus);
}

export function sanitizeQuizPlayerName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export function sortQuizLeaderboard(entries: QuizLeaderboardEntry[]): QuizLeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function validateLeaderboardSubmission(input: {
  playerName: string;
  className?: string;
  subject: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  maxStreak: number;
}): { valid: true; sanitized: Omit<QuizLeaderboardEntry, 'entryId' | 'createdAt'> } | { valid: false; error: string } {
  const playerName = sanitizeQuizPlayerName(input.playerName || '');
  if (playerName.length < 2) {
    return { valid: false, error: 'Please enter a valid name (at least 2 characters).' };
  }
  if (!VALID_QUIZ_SUBJECT_IDS.has(input.subject)) {
    return { valid: false, error: 'Invalid quiz subject selected.' };
  }
  const totalQuestions = Math.floor(Number(input.totalQuestions));
  const correctCount = Math.floor(Number(input.correctCount));
  const maxStreak = Math.floor(Number(input.maxStreak));
  const rawScore = Math.floor(Number(input.score));

  if (!Number.isFinite(totalQuestions) || totalQuestions < 1 || totalQuestions > 20) {
    return { valid: false, error: 'Invalid total question count.' };
  }
  if (!Number.isFinite(correctCount) || correctCount < 0 || correctCount > totalQuestions) {
    return { valid: false, error: 'Invalid correct answer count.' };
  }
  const maxPossibleScore = correctCount * QUIZ_MAX_POINTS_PER_QUESTION;
  if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > maxPossibleScore) {
    return { valid: false, error: 'Quiz score failed integrity validation.' };
  }
  const safeStreak = Math.max(0, Math.min(correctCount, Number.isFinite(maxStreak) ? maxStreak : 0));
  const className = sanitizeQuizPlayerName(input.className || '').slice(0, 30) || undefined;

  return {
    valid: true,
    sanitized: {
      playerName,
      className,
      subject: input.subject as QuizSubjectId,
      score: rawScore,
      correctCount,
      totalQuestions,
      maxStreak: safeStreak,
    },
  };
}
