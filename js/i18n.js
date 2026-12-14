// English / 繁體中文 (Hong Kong) for the app's own buttons, menus and messages.
// Screens are written in English; when Chinese is on, text is swapped as it appears.
// Book content and questions are never translated here (they are already in the book's language).

const EXACT = {
  'Answer': '答案',
  'You chose': '你選了',
  'Marks were for': '得分要點',
  'This set was tough. Buddy’s suggestion below is the quickest way up.': '這一組比較難。按下面 Buddy 的建議做，進步最快。',
  'Your answers': '你的答案',
  'Parent dashboard': '家長主頁',
  'Speaking': '說話',
  'DSE Paper 4, one-minute answers': 'DSE 卷四，一分鐘回應',
  'New to this book? Find your level first': '第一次用這本書？先找出你的程度',
  'Start level check': '開始程度評估',
  'Not now': '稍後再說',
  'Take it again': '再做一次',
  'Find your level': '找出你的程度',
  'Level check': '程度評估',
  'Up next': '下一章',
  'Your choice': '你選的章節',
  'Learn': '學習',
  'New to a chapter? Buddy teaches it step by step, with quick checks as you go. Then practise it below.': '第一次讀這一章？Buddy 會一步一步教你，每步都有小測。學完再在下面練習。',
  'Not learned yet · about 5 min': '未學 · 約 5 分鐘',
  'Start lesson': '開始上課',
  'Learn again': '再學一次',
  'Or choose a chapter': '或選擇章節',
  'Choose…': '選擇…',
  'More ways to study': '更多溫習方法',
  'Chapter test': '章節測驗',
  'Timed, like a school test': '限時，好似學校測驗',
  'Key points to revise': '溫習重點',
  'Quick-fire recall': '快速記憶',
  'DSE-style or worksheet': 'DSE 模式或工作紙',
  '· tick a chapter first': '· 請先剔選章節',
  '1. Choose chapters to practise': '1. 選擇要練習的章節',
  'Writing · 寫作': '寫作 · Writing',
  'DSE-style feedback, then redraft': 'DSE 式評語，再修改',
  'Reading your textbook…': '正在閱讀你的課本…',
  'Picking an important idea…': '正在挑選重要概念…',
  'Writing a question…': '正在出題…',
  'Checking the answer is right…': '正在檢查答案是否正確…',
  'Making sure it’s clear…': '正在確保題目清楚…',
  'Almost there…': '差不多好了…',
  'Ready when you are!': '準備好就開始！',
  // home
  'Exam practice from your textbooks': '用你的課本溫習應試',
  'Add a textbook': '加入課本',
  'Find your textbook and practise any chapter': '搵你的課本，練習任何章節',
  'Search by title, subject or book code': '以書名、科目或課本編號搜尋',
  'Search the library': '搜尋課本庫',
  'Find a textbook': '搵課本',
  'My textbooks': '我的課本',
  'Find in my textbooks': '搵我的課本',
  'All': '全部',
  'Other': '其他',
  'My uploads': '我上載的',
  'None of your textbooks match.': '冇課本符合。',
  'Try another word, or tap Add a textbook to search the library.': '試下其他字，或者撳「加入課本」喺課本庫搜尋。',
  'No textbooks yet. Tap Add a textbook to find yours in the library.': '仲未有課本。撳「加入課本」喺課本庫搵你本書。',
  'Subjects': '科目',
  'No textbooks yet. Search above to add one from the library.': '仲未有課本。喺上面搜尋，從課本庫加入。',
  'Not in the library? Upload your own PDF': '課本庫冇你本書？上載你自己的 PDF',
  'Review across all textbooks': '溫習所有課本',
  'Spaced review': '間隔溫習',
  'Start': '開始',
  'Questions you answer come back here to help you remember them.': '你答過的題目會喺呢度再出現，幫你記得更牢。',
  'Weak topics': '弱項',
  'Questions you found hard': '你覺得難的題目',
  'Mini mock': '小型模擬測驗',
  'Mock exam': '模擬考試',
  'DSE-style, timed': 'DSE 模式，限時作答',
  'Which textbook?': '哪一本課本？',
  'Practise the questions you found hard.': '練習你覺得難的題目。',
  'You choose the chapters and length next.': '下一步選擇章節和長度。',
  'All my textbooks': '我的所有課本',
  'Introduction': '引言',
  'More options': '更多選項',
  'Fewer options': '較少選項',
  'Find a chapter': '搜尋章節',
  'Tick at least one chapter': '請剔選最少一個章節',
  'No chapter matches.': '沒有符合的章節。',
  'Search the library by title, subject or book code. PrepBuddy turns each chapter into exam practice, notes and flashcards, and marks your answers.': '以書名、科目或課本編號搜尋課本庫。PrepBuddy 會把每一章變成應試練習、筆記和溫習卡，並批改你的答案。',
  'Check the spelling or the book code and try again.': '請檢查拼寫或課本編號，再試一次。',
  'Exam ready': '準備應考',
  'Passed timed tests': '通過限時測驗',
  'Covered every part': '涵蓋每個部分',
  'Accurate in practice': '練習準確',
  'Deep understanding': '深入理解',
  'Remembered over time': '長期記得',
  'Mistakes fixed': '錯題已改正',
  'How this is worked out': '如何計算',
  'A chapter can’t go above 70% until you pass a timed test on it, or reach 100% until you’ve passed two on different days.': '未通過該章的限時測驗前，掌握程度最多 70%；要在不同日子通過兩次測驗才可達到 100%。',
  'Proven in tests and remembered. Keep up your reviews.': '已在測驗中證明並記得。繼續定期溫習。',
  'Take a chapter test': '進行章節測驗',
  'Could not prepare the test.': '未能準備測驗。',
  'Mastered': '已掌握',
  'Well versed': '掌握得不錯',
  'Building up': '逐步建立中',
  'Just started': '剛剛開始',
  'Not started': '未開始',
  'mastered': '掌握',
  'You know this book well. Keep up your reviews.': '你已熟悉這本課本，繼續定期溫習。',
  'Practise a chapter to see how ready you are.': '練習一個章節，看看你準備得如何。',
  'Get me closer to 100%': '幫我邁向 100%',
  'How ready you are': '你準備得如何',
  'Mastery counts how much of each book you’ve practised, how well, and whether you’ve kept it fresh with reviews.': '掌握程度計算你練習了每本課本多少內容、表現如何，以及有否定期溫習。',
  'Every chapter is at 100%. Keep up your reviews!': '每一章都已達 100%，繼續定期溫習！',
  'Start with your textbook': '由你的課本開始',
  'Find it in the library, or upload the PDF. PrepBuddy turns each chapter into exam practice, notes and flashcards, and marks your answers.': '在課本庫搜尋，或上載 PDF。PrepBuddy 會把每一章變成應試練習、筆記和溫習卡，並批改你的答案。',
  'Upload your own PDF': '上載你自己的 PDF',
  'Today’s plan': '今日計劃',
  'Keep going': '繼續努力',
  'Practise': '練習',
  'Open': '打開',
  'Choose': '選擇',
  'Reviews done': '今日溫習完成',
  'Practise your first chapter': '練習你的第一章',
  'Questions you didn’t get fully right': '未完全答對的題目',
  'See all': '查看全部',
  'Add a book': '加入課本',
  'Practice': '練習',
  'My upload': '自行上載',
  'Books': '課本',
  'Today': '今日',
  'Mistakes': '錯題',
  'Progress': '進度',
  'Settings': '設定',
  'See progress': '查看進度',
  "Today's plan": '今日計劃',
  'chapter': '個章節', 'chapters': '個章節',
  'questions ready': '條題目已準備好', 'question ready': '條題目已準備好',
  'answered': '條已作答',
  '1. Your chapter': '1. 你的章節',
  'mastery': '掌握度',
  'Mastery': '掌握度',
  'Get started': '開始',
  'Get me closer to 100%': '帶我更接近 100%',
  'Not started yet': '未開始',
  'What is this question asking?': '這條題目在問甚麼？',
  'Explain the key words': '解釋關鍵字',
  'Give me a hint': '給我一點提示',
  'to choose ·': '選擇 ·',
  'for next': '下一題',
  'Talk it through': '講出嚟問',
  'The questions you didn’t get fully right, mixed together so you can fix them.': '你未完全答對的題目，混合在一起讓你改正。',
  'The questions you didn’t get fully right, mixed together so you can fix them. Choose a textbook.': '你未完全答對的題目，混合在一起讓你改正。請選擇課本。',
  'A DSE-style paper: Section A multiple choice, then Section B written questions, timed. Choose a textbook, then the chapters and length.': 'DSE 模式試卷：甲部多項選擇題，然後乙部文字題，限時作答。先選課本，再選章節和長度。',
  'No weak topics yet': '暫時未有弱項',
  'As you practise, the questions you find hard collect here so you can come back and fix them.': '你練習時覺得難的題目會集中在這裏，方便你回來改正。',
  'Practise a chapter': '練習一個章節',
  'Answer a few questions first': '先答幾條題目',
  'Questions you found hardest so far': '你目前覺得最難的題目',
  'AI usage on this device': '這部裝置的 AI 用量',
  'Tokens used since you last reset. Reading PDFs happens on your device and uses no tokens.': '自上次重設以來使用的 token。讀取 PDF 在你的裝置上進行，不會用到 token。',
  'Estimated cost:': '估計費用：',
  'Questions that passed checking:': '通過檢查的題目：',
  "Costs are estimates from Claude's published prices; your bill on console.anthropic.com is the exact figure. Older entries made before this update have no cost recorded.": '費用是按 Claude 公佈的價格估算；實際金額以 console.anthropic.com 的帳單為準。這次更新前的記錄沒有費用資料。',
  'Reset the counter': '重設計數',
  'Language': '語言',
  'For PrepBuddy’s buttons and messages. Your textbooks and their questions stay in the book’s own language.': 'PrepBuddy 的按鈕和訊息。你的課本和題目會保持課本本身的語言。',
  'Your name': '你的名字',
  'Used to greet you and on the weekly report you send your parents.': '用嚟同你打招呼，亦會顯示喺你傳俾家長的每週報告。',
  'AI usage': 'AI 用量',
  'How much the AI has been used on this device for questions, marking, the tutor and the coach, and what it cost.': '呢部裝置用咗幾多 AI（出題、批改、導師和教練）以及費用。',
  'See AI usage': '查看 AI 用量',
  'Prototype. Your textbooks, questions and progress are saved on this device only.': '試用版。你的課本、題目和進度只儲存喺呢部裝置。',
  'See your progress and send a report to your parents': '查看你的進度，並傳送報告給家長',
  'Back to Books': '返回課本',
  'Main': '主選單',
  'Thanks. You won’t see this question again.': '多謝。你不會再看到這條題目。',
  'Checking chapter names…': '正在檢查章節名稱…',
  'Chapter names wrong? Edit chapters': '章節名稱有誤？編輯章節',
  'Edit chapters': '編輯章節',
  'Fix chapter names, merge or split chapters, or hide parts that aren’t for revising (like answers or the index). Your questions and progress are kept.': '修改章節名稱、合併或分拆章節，或隱藏不用溫習的部分（例如答案或索引）。你的題目和進度會保留。',
  'Library books can be renamed, merged or hidden.': '課本庫的課本可以改名、合併或隱藏章節。',
  'Splitting needs the book uploaded again (books uploaded before today can still be renamed, merged or hidden).': '分拆章節需要重新上載課本（之前上載的課本仍可改名、合併或隱藏）。',
  'Merge with next': '與下一章合併',
  'Split': '分拆',
  'Hide': '隱藏',
  'Show': '顯示',
  'Split here': '在這裏分拆',
  'Start a new chapter at page': '新章節由這一頁開始',
  'Done': '完成',
  'Chapter name': '章節名稱',
  'Saved': '已儲存',
  'Chapters merged': '已合併章節',
  'Chapter split. Check the new chapter’s name.': '已分拆章節，請檢查新章節的名稱。',
  'A book needs at least one chapter.': '一本課本最少要有一個章節。',
  'Type': '打字',
  'Write by hand': '手寫',
  'Undo': '復原',
  'Clear': '清除',
  'More space': '加大空間',
  'How to answer': '作答方式',
  'Writing area: write your answer with your finger or a stylus': '書寫區：用手指或觸控筆寫下答案',
  'Mistake book': '錯題簿',
  'Every question you didn’t get fully right is kept here. Get it right again and it moves to Mastered.': '你未完全答對的題目都會收集在這裏。再次答對後會移到「已掌握」。',
  'The answer options are shuffled, so you can’t just remember the letter.': '選項次序已打亂，不能只記住答案字母。',
  'Nothing here. Questions you get wrong will appear here automatically.': '暫時沒有錯題。答錯的題目會自動加到這裏。',
  'Questions you get right after missing them will appear here.': '之前答錯、後來答對的題目會顯示在這裏。',
  'Subject type': '科目類型',
  'Science': '科學',
  'Maths': '數學',
  'Language': '語文',
  'Humanities': '人文學科',
  'Questions test ideas, experiments and data.': '題目考核概念、實驗和數據。',
  'Calculation questions with method marks; a maths keyboard helps you type working.': '計算題設步驟分；數學鍵盤方便你輸入步驟。',
  'Comprehension, vocabulary, grammar and writing tasks marked with a rubric.': '閱讀理解、詞彙、語法及按評分準則批改的寫作題。',
  'Source- and data-based questions, and “to what extent” questions.': '資料題、數據題及「在多大程度上」的評論題。',
  'New questions will suit this subject': '新題目會配合這個科目',
  'Write your answer here': '在這裏寫你的答案',
  'Show your working, one step per line': '寫出步驟，每行一步',
  'Method marks are given for correct working, even if the final answer is wrong.': '即使最終答案錯了，正確的步驟仍可得分。',
  'Not marked': '未批改',
  'Try marking again': '再試批改',
  'Marked by AI against the rubric.': '由 AI 按評分準則批改。',
  'How to improve it': '如何改進',
  'Maths symbols': '數學符號',
  'Writing': '寫作',
  'Tutor (I don’t get it)': 'AI 導師（我不明白）',
  'Notes and flashcards': '筆記及溫習卡',
  'I don’t get it': '我不明白',
  'Talk': '傾偈',
  'Talk it through': '講出嚟問',
  'Ask about this question': '問問這條題目',
  'Close': '關閉',
  'Why is my answer wrong?': '為甚麼我答錯了？',
  'Explain it more simply': '用簡單一點的方法解釋',
  'Go through it step by step': '一步一步解釋',
  'Give me another example': '再給我一個例子',
  'Type your question…': '輸入你的問題…',
  'Send': '傳送',
  'The tutor is not available right now. Try again in a moment.': 'AI 導師暫時未能使用，請稍後再試。',
  'Notes': '筆記',
  'Flashcards': '溫習卡',
  'Revision notes': '溫習筆記',
  'Print': '列印',
  'Writing notes from your textbook…': '正在根據你的課本編寫筆記…',
  'Written by AI from your textbook. If something looks wrong, check it against the book.': '由 AI 根據你的課本編寫。如發現錯誤，請對照課本。',
  'Practise with flashcards': '用溫習卡練習',
  'Notes are saved on this device, so they open instantly next time.': '筆記會儲存在這部裝置，下次可即時打開。',
  'Make these notes again': '重新編寫筆記',
  'Couldn’t make notes for this chapter. Try again in a moment.': '未能為這一章編寫筆記，請稍後再試。',
  'Making your flashcards': '正在製作溫習卡',
  'Written from your textbook. The first time takes about 20–40 seconds per chapter.': '根據你的課本編寫。首次製作每章約需 20–40 秒。',
  'Couldn’t make flashcards': '未能製作溫習卡',
  'Tap to see the answer': '按一下查看答案',
  'Show answer': '顯示答案',
  'Again': '再來一次',
  'Got it': '記得了',
  'Flashcards · done': '溫習卡 · 完成',
  'known first time': '第一次已記得',
  'You knew every card first time.': '你第一次已記得全部溫習卡。',
  'Shuffle all and go again': '打亂次序再做一次',
  'Practise questions on these chapters': '練習這些章節的題目',
  'Stop flashcards': '停止溫習卡',
  'No weak spots yet': '暫時沒有弱項',
  '12 questions, 20 min': '12 題，20 分鐘',
  'My progress': '我的進度',
  'This week, and a report to send your parents': '今個星期的表現，以及可傳給家長的報告',
  'Prototype. Your textbooks, questions and progress are saved on this device only. Questions are written by AI and checked by AI; tap "Report a problem" if one looks wrong.':
    '試用版。你的課本、題目和進度只儲存在這部裝置。題目由 AI 編寫及檢查；如發現錯誤，請按「報告問題」。',
  'AI usage': 'AI 用量',
  'uploaded': '自行上載',
  // library
  'Textbook library': '課本庫',
  'Book code matched': '課本編號吻合',
  'Add to my textbooks': '加入我的課本',
  'Added · open': '已加入 · 打開',
  'Adding…': '加入中…',
  'Check the book code, or upload your own PDF from the home screen.': '請檢查課本編號，或在主頁上載你自己的 PDF。',
  'Added to your textbooks': '已加入你的課本',
  'The library could not be loaded.': '未能載入課本庫。',
  'Part of this textbook could not be downloaded. Please try again.': '部分課本內容未能下載，請再試。',
  'Could not add this textbook.': '未能加入這本課本。',
  // upload
  'Reading your book': '正在讀取你的課本',
  'Opening the file…': '正在打開檔案…',
  'That book couldn\'t be read': '未能讀取這本書',
  'That book couldn’t be read': '未能讀取這本書',
  'Back to home': '返回主頁',
  'No chapters with enough text were found in this PDF.': '這個 PDF 內找不到有足夠文字的章節。',
  'This file is over 300 MB. Try a smaller PDF or one chapter at a time.': '檔案超過 300 MB。請試較細的 PDF，或每次上載一章。',
  'This PDF has almost no text. It may be scanned pages (pictures of text), which PrepBuddy cannot read yet.':
    '這個 PDF 幾乎沒有文字，可能是掃描頁（文字的圖片），PrepBuddy 暫時未能讀取。',
  // book screen
  '1. Choose chapters': '1. 選擇章節',
  'Select all': '全選',
  'Clear all': '全部取消',
  'New questions will be made': '會編寫新題目',
  'Remove from my textbooks': '從我的課本移除',
  '2. Set up your practice': '2. 設定練習',
  'Questions': '題型',
  'How many': '題數',
  'MCQ': '選擇題',
  'Written': '文字題',
  'Both': '兩者都要',
  'Tick at least one chapter above': '請在上面剔選最少一個章節',
  'Or make a DSE-style mock exam / worksheet': '或製作 DSE 模式模擬考試／工作紙',
  'Fewer questions': '減少題目',
  'More questions': '增加題目',
  'Back to chapters': '返回章節',
  // remove
  'Remove this textbook?': '移除這本課本？',
  'This deletes from this device:': '以下內容會從這部裝置刪除：',
  'Remove and delete my progress': '移除並刪除我的進度',
  'Keep this textbook': '保留這本課本',
  'Textbook and its progress removed': '已移除課本及其進度',
  'You can add the book again from the library, but your progress will start from zero.': '你可以從課本庫再次加入，但進度會由零開始。',
  'To use it again you will need to upload the PDF again.': '如要再用，需要重新上載 PDF。',
  // practice
  'End session': '結束練習',
  'Recall': '記憶',
  'Understand': '理解',
  'Apply': '應用',
  'Analyse / evaluate': '分析／評鑑',
  'Correct': '答對了',
  'Report a problem': '報告問題',
  'Next question': '下一題',
  'See results': '查看結果',
  'Finish and review': '完成並檢討',
  'Mark my answer': '批改我的答案',
  'Show the answer without trying': '不作答，直接看答案',
  'Type, or tap the microphone on your keyboard to speak': '打字，或按鍵盤上的咪高峰用語音輸入（可以講廣東話）',
  'Aim for one clear point per mark.': '每一分寫一個清楚的要點。',
  'No answer written': '未有作答',
  'No answer written.': '未有作答。',
  'Marking your answer…': '正在批改你的答案…',
  'Checking it against the mark scheme, point by point.': '正逐點對照評分準則。',
  'Mark scheme (ticked = points you earned):': '評分準則（已剔＝你取得的分數）：',
  'Mark scheme:': '評分準則：',
  'Marked by AI. Think it got one wrong? Tap a point to change it.': '由 AI 批改。覺得批錯？按一下該要點修改。',
  'Tip:': '提示：',
  'Thanks. This question is flagged for checking.': '多謝。這題已標記待檢查。',
  'Tap × again to stop and see your results': '再按一次 × 停止並查看結果',
  'Review': '檢討',
  'Time to review. Tick the points you made in written answers.': '開始檢討。文字題會由 AI 批改。',
  'The AI marker is not available right now.': 'AI 批改暫時未能使用。',
  'You seem to be offline, so the AI could not mark this.': '你似乎未連接網絡，AI 未能批改。',
  'Tick the points you made instead.': '請自行剔選你寫到的要點。',
  'Time\'s up': '時間到',
  "Time's up": '時間到',
  // waiting
  'Writing your questions': '正在編寫你的題目',
  'Preparing the next question': '正在準備下一題',
  'Quick recap': '快速重溫',
  'Getting your questions ready': '正在準備你的題目',
  'Your next question is almost ready': '下一題快準備好了',
  'Your first question is ready': '第一題已準備好',
  'While you wait, a quick look at this chapter': '等候期間，快速重溫這一章',
  'A quick look while it’s checked': '檢查期間，快速重溫一下',
  'Start practising': '開始練習',
  'Homework help': '功課輔導', 'Learn this chapter first': '先上一課', 'Learn this chapter first (the first ticked)': '先上一課（第一個已選章節）', '默書 · Dictation': '默書', 'I read, you write': '我讀，你寫', 'Snap a photo, get hints': '拍照，取得提示',
  'Difficulty': '難度', 'Auto': '自動', 'Easy': '容易', 'Medium': '中等', 'Hard': '困難', 'Master': '大師',
  'Time allowed': '作答時間', 'No time limit': '不限時', 'Suggested time, at about exam pace.': '建議時間，大約是考試的速度。', 'Suggested time, at about exam pace': '建議時間，大約是考試的速度',
  'No timer. Good for learning, but it won’t feel like the real exam.': '不計時，適合學習，但不像真正考試。', 'use it': '使用', 'Start': '開始', '5 minutes added': '已加 5 分鐘', 'Mini mock': '小型模擬',
  'Ask Buddy': '問 Buddy', 'I can explain what the question means or give you a hint, without giving away the answer. You can also ask me about anything else, like how to use the app.': '我可以解釋題目的意思或給你提示，但不會直接告訴你答案。其他問題，例如怎樣使用這個程式，也可以問我。', 'Your study coach: sees your scores, mistakes and reviews': '你的溫習教練：看得到你的分數、錯題和溫習', 'About this question, or anything else': '關於這題，或其他問題都可以問', 'About the app or your studies': '程式使用或溫習問題都可以問', 'Ask me anything…': '有甚麼都可以問我…',
  'Need help? Ask me anything about PrepBuddy or your studies.': '需要幫忙？PrepBuddy 或溫習上的問題都可以問我。',
  'I can’t find my book': '我找不到我的課本', 'How do I add a textbook?': '怎樣加入課本？', 'What is a book code?': '甚麼是課本編號？',
  'How do I start practising?': '怎樣開始練習？', 'What is a chapter test?': '甚麼是章節測驗？', 'How do I fix my mistakes?': '怎樣改正錯題？',
  'Which mistakes first?': '先做哪些錯題？', 'What do these numbers mean?': '這些數字是甚麼意思？', 'How do I send the report to my parents?': '怎樣把報告傳給家長？',
  'How do I change the language?': '怎樣更改語言？', 'What are stars?': '甚麼是星星？', 'How do I earn more stars?': '怎樣賺更多星星？', 'How do rewards work?': '獎勵怎樣運作？',
  'What should I do next?': '我下一步應該做甚麼？',
  'Stars and rewards': '星星與獎勵',
  'Earn stars for practising and spend them on rewards your parents choose. On automatically for primary school books.': '練習可以賺星星，再用星星換領爸爸媽媽設定的獎勵。小學課本會自動開啟。',
  'Get one right again and it moves to Mastered.': '再答對一次，就會移到「已掌握」。',
  'Quick 5': '快速 5 題', 'Redo': '重做',
  'Nothing to fix right now': '暫時沒有要改正的題目',
  'Nothing mastered yet': '暫時未有已掌握的題目',
  'Questions you get wrong are saved here automatically, so you can come back and get them right.': '答錯的題目會自動存在這裡，方便你回來改正。',
  'When you get a question right after missing it, it moves here.': '答錯過的題目再答對後，會移到這裡。',
  'Stuck? Ask me.': '卡住了？問我吧。',
  'Want to understand it better?': '想理解得更透徹？',
  'I can explain what the question means or give you a hint. I won’t give away the answer.': '我可以解釋題目的意思，或給你提示，但不會直接告訴你答案。',
  'Ask why the answer is right, or have it explained another way.': '可以問為甚麼這是答案，或請我用另一個方法解釋。',
  'Pick an answer to see if it’s right, with the explanation.': '選一個答案，就會知道對不對，並看到解釋。',
  'Your marks and feedback appear here when you press Mark my answer.': '按「批改我的答案」後，分數和回饋會在這裡顯示。',
  'I don’t know this one. Show me the answer': '我不懂這題，給我看答案',
  'It goes into your Mistake book so you can try it again later.': '這題會放進錯題簿，方便你之後再試。',
  'One more look before you start': '開始前再看一眼',
  'tap to start now': '按此立即開始',
  'Next card ›': '下一張 ›',
  'Checking your next question': '正在檢查下一題',
  'Each question is written from your textbook, then checked by a second AI.': '每條題目都根據你的課本編寫，再由另一個 AI 檢查。',
  'Key term': '關鍵詞', 'Key idea': '重點', 'Exam tip': '考試貼士',
  'Keep going': '繼續加油', 'Little and often': '少量多次', 'Stuck?': '卡住了？',
  'Getting a question wrong now is how you get it right in the exam. Every mistake is saved in your Mistake book.': '現在答錯，考試時就會答對。每個錯誤都會存進你的錯題簿。',
  'Short, regular practice beats cramming the night before.': '短時間、定期練習，比考試前一晚臨急抱佛腳更有效。',
  'Read every option before you choose. In DSE papers the wrong options are often almost right.': '選擇前先看清每個選項。DSE 的錯誤選項往往看似正確。',
  'Ask the tutor beside the question for a hint. Working it out yourself makes it stick.': '可以向題目旁的導師要提示。自己想通，記得更牢。',
  'Done before. A quick recap while the next new question is checked': '之前做過的題目，在新題目檢查期間快速重溫',
  'Couldn’t make questions': '未能編寫題目',
  'No more questions right now': '暫時沒有更多題目',
  'Try again': '再試一次',
  'See my results': '查看我的結果',
  'Back': '返回',
  'Try this chapter again in a moment.': '請稍後再試這一章。',
  'New questions on the ideas you missed': '針對你答錯的概念的新題目',
  'Each question is written from your textbook, then checked by a second AI. The first ones take 30–60 seconds; after that the next set is made while you practise.':
    '每條題目都根據你的課本編寫，再由另一個 AI 檢查。首批需時 30–60 秒，之後會在你練習時準備下一批。',
  'No internet connection. Questions need a connection to be made.': '沒有網絡連線。編寫題目需要上網。',
  'You seem to be offline.': '你似乎未連接網絡。',
  'This chapter’s text is missing on this device. Try uploading the book again.': '這部裝置上找不到這一章的內容，請重新上載課本。',
  'This chapter’s text is missing on this device.': '這部裝置上找不到這一章的內容。',
  'No questions could be made from this chapter. It may not have enough teaching content.': '未能為這一章編寫題目，可能內容不足。',
  'Something went wrong.': '出現問題。',
  'Couldn’t make drill questions this time. Try again.': '這次未能編寫操練題目，請再試。',
  // access code
  'Enter your access code': '輸入使用碼',
  'PrepBuddy is in testing. You need a code to make new questions. Ask the person who invited you.': 'PrepBuddy 正在試用階段，編寫新題目需要使用碼。請向邀請你的人索取。',
  'Access code': '使用碼',
  'Continue': '繼續',
  // summary
  'Excellent work': '非常好',
  'Good, solid work': '做得不錯',
  'Getting there': '漸入佳境',
  'Your answers': '你的答案',
  'You know this well. Reviews over the next few days will lock it in.': '你掌握得很好。未來幾天溫習一下，就能牢牢記住。',
  'A few slips to tidy up, then you’re there.': '還有幾處小錯，修正後就達標了。',
  'Fix the ones you missed and you’ll be well on your way.': '改正答錯的題目，你就會進步得很快。',
  'This set was tough. Drilling the ones you missed is the fastest way up.': '這組題目不容易。操練答錯的題目，是進步最快的方法。',
  'Exam conditions': '考試模式',
  'Answers and marks come at the end, like the real paper.': '和真正的考試一樣，答案和分數會在最後顯示。',
  'Pick an answer': '選一個答案',
  'You’ll see straight away if it’s right, with the explanation here.': '你會即時知道答對與否，解釋會顯示在這裏。',
  'Write your answer': '寫下你的答案',
  'When you press Mark my answer, your marks and feedback show here.': '按「批改我的答案」後，分數和評語會顯示在這裏。',
  ' to choose · ': ' 選擇答案 · ',
  ' for next': ' 下一題',
  'What’s wrong with this question?': '這條題目有甚麼問題？',
  'The answer is wrong': '答案錯了',
  'The question doesn’t make sense': '題目不合理或看不明白',
  'It needs a diagram or table I can’t see': '題目需要我看不到的圖或表',
  'It’s not from my textbook': '內容不是來自我的課本',
  'Spelling or formatting mistake': '錯字或格式問題',
  'Something else': '其他',
  'Tell us more (optional)': '補充說明（可不填）',
  'Send report': '提交報告',
  'Sending…': '提交中…',
  'You reported this question. We’ll check it.': '你已報告這條題目，我們會檢查。',
  ' Thanks. We’ve sent this to the PrepBuddy team to check. You won’t see this question again.': ' 謝謝！已交給 PrepBuddy 團隊檢查。你不會再看到這條題目。',
  'Thanks. We’ve sent this to the PrepBuddy team to check. You won’t see this question again.': '謝謝！已交給 PrepBuddy 團隊檢查。你不會再看到這條題目。',
  'Thanks. We’ll send this when you’re back online. You won’t see this question again.': '謝謝！恢復連線後會自動提交。你不會再看到這條題目。',
  'Your study coach': '你的溫習教練',
  'Sees your scores, mistakes and reviews': '會參考你的分數、錯題和溫習進度',
  'How am I doing?': '我現在表現如何？',
  'What should I work on this week?': '這星期我應該集中溫習甚麼？',
  'Which chapter is my weakest?': '哪一章是我最弱的？',
  'Make me a plan for today': '幫我定今天的溫習計劃',
  'Ask about your progress…': '問問你的學習進度…',
  'Study coach': '溫習教練',
  'The coach is not available right now. Try again in a moment.': '教練暫時未能回應，請稍後再試。',
  'Home': '主頁',
  'Worth another go': '值得再試一次',
  'Redo this set (shuffled)': '重做這一組（次序打亂）',
  'Weak-spot drill': '弱項操練',
  'Questions you got right come back later and later. The ones you missed come back tomorrow.': '答對的題目會相隔愈來愈久才再出現；答錯的明天會再出現。',
  'Nothing to review today.': '今日沒有需要溫習的題目。',
  'Practise a chapter first, then come back here.': '請先練習一個章節，再回來這裏。',
  'Answer a few questions first, so PrepBuddy knows your weak spots.': '請先答幾條題目，PrepBuddy 才知道你的弱項。',
  // papers
  'Mock exam or worksheet': '模擬考試或工作紙',
  'A DSE-style paper:': 'DSE 模式試卷：',
  'Section A': '甲部',
  'Section B': '乙部',
  'multiple choice, then': '多項選擇題，然後',
  'written questions. Sit it timed here and get it marked, or print it with an answer key.': '文字題。可在這裏限時應考並獲批改，或連答案列印出來。',
  'Chapters': '章節',
  'Change chapters': '更改章節',
  'Length': '長度',
  'Short': '短卷',
  'Half paper': '半份試卷',
  'Full paper': '整份試卷',
  'Section A · MCQ': '甲部 · 多項選擇題',
  'Section B · Written': '乙部 · 文字題',
  'Section B · written': '乙部 · 文字題',
  'Time allowed:': '作答時間：',
  'Fewer MCQs': '減少多項選擇題',
  'More MCQs': '增加多項選擇題',
  'Fewer written questions': '減少文字題',
  'More written questions': '增加文字題',
  'Print worksheet with answer key': '列印工作紙（附答案）',
  'Print as a worksheet': '列印為工作紙',
  'written questions. Sit it timed here and get it marked, or print it and enter your answers in the app afterwards to get them marked.': '文字題。可在這裏限時應考並獲批改，或列印出來，完成後在應用程式輸入答案以獲批改。',
  'Name on every page': '每頁顯示的名字',
  'Add your name first. It is printed on every page.': '請先輸入名字，名字會印在每一頁。',
  'There is no answer key on the paper. When you finish, open PrepBuddy, tap': '試卷不附答案。完成後打開 PrepBuddy，按',
  'Mark a printed worksheet': '批改已列印的工作紙',
  'and enter your answers to get them marked.': '並輸入答案以獲批改。',
  'Enter the answers you wrote on paper': '輸入你在紙上寫的答案',
  'Printed worksheets': '已列印的工作紙',
  'Pick the worksheet you did. Check the code at the bottom of the page. Enter what you wrote on paper, and PrepBuddy marks it.': '選擇你做過的工作紙（編號印在每頁底部），輸入你在紙上寫的答案，PrepBuddy 會為你批改。',
  'No printed worksheets yet. Open a textbook, choose Mock exam, then Print as a worksheet.': '仲未有列印過的工作紙。打開課本，選擇模擬考試，再按「列印為工作紙」。',
  'Enter answers': '輸入答案',
  'Mark again': '再批改一次',
  'Print again': '再列印',
  'Practise from your own textbook: prepbuddy.givingtree.sg': '用你自己的課本練習：prepbuddy.givingtree.sg',
  'Preparing your paper': '正在準備你的試卷',
  'Checking which questions are ready…': '正在檢查已有的題目…',
  'Cancel': '取消',
  'DSE-style mock exam': 'DSE 模式模擬考試',
  'Section B: written questions': '乙部：文字題',
  'No questions could be made for these chapters.': '未能為這些章節編寫題目。',
  'Could not prepare the paper.': '未能準備試卷。',
  'Worksheet ready': '工作紙已準備好',
  'Print or save as PDF': '列印或儲存為 PDF',
  'On a phone: tap the button, then choose': '用手機：按上面的按鈕，然後選擇',
  'Save as PDF': '儲存為 PDF',
  'or share the PDF. The answer key starts on a new page.': '或分享 PDF。答案由新一頁開始。',
  'Section A · Multiple choice': '甲部 · 多項選擇題',
  'Section B · Written': '乙部 · 文字題',
  'Choose the best answer for each question.': '每題選出最適當的答案。',
  'Answer all questions in the spaces provided.': '在空位作答所有題目。',
  'Answer key': '答案',
  'Name:': '姓名：',
  'Class:': '班別：',
  'All chapters': '所有章節',
  '1 mark': '1 分',
  // progress / report screen
  'Last 7 days': '過去 7 日',
  'questions': '題目',
  'practising': '練習時間',
  'correct': '正確',
  'Your report for parents': '給家長的報告',
  'A one-page summary of this week: practice, scores by chapter, what is improving and what needs work.': '一頁摘要：本週練習、各章分數、進步之處和需要加強的地方。',
  'Your name on the report': '報告上的名字',
  'e.g. Ka Yan': '例如：嘉欣',
  'Preview the report': '預覽報告',
  'Send report to parent': '傳送報告給家長',
  'Opens WhatsApp or another app with a link. Your parent doesn\'t need to sign in.': '會用 WhatsApp 或其他應用程式傳送連結，家長不需登入。',
  'Send the report': '傳送報告',
  'Send on WhatsApp': '用 WhatsApp 傳送',
  'Copy the link': '複製連結',
  'Link copied': '已複製連結',
  'Copy this link:': '複製這個連結：',
  // misc
  'Back to chapters ': '返回章節',
};

// Text with numbers or names in it.
const PATTERNS = [
  [/^About (\d+) quick questions, about 5 minutes\. Then every chapter starts at the right level for you\.$/, '約 $1 條快速題目，大約 5 分鐘。之後每一章都會由適合你的程度開始。'],
  [/^✓ Level check done (.+) ·$/, '✓ 已於 $1 完成程度評估 ·'],
  [/^· about 5 min$/, '· 約 5 分鐘'],
  [/^✓ Learned (.+)$/, '✓ 已於 $1 學完'],
  [/^(\d+) of (\d+) learned$/, '已學 $1／$2 章'],
  [/^Suggested: (\d+) min\.?$/, '建議：$1 分鐘'],
  [/^(\d+) min$/, '$1 分鐘'],
  [/^Start mock exam · (\d+) min$/, '開始模擬考試 · $1 分鐘'],
  [/^Start mock exam · no time limit$/, '開始模擬考試 · 不限時'],
  [/^(\d+) questions? to get right$/, '$1 題要改正'],
  [/^(\d+) fixed this week$/, '本星期改正了 $1 題'],
  [/^Redo all (\d+)$/, '全部重做（$1 題）'],
  [/^Show (\d+) more$/, '顯示多 $1 題'],
  [/^Starting in (\d)…\s*$/, '$1 秒後開始…'],
  [/^(\d+) of (\d+) ready$/, '已準備 $1 / $2 題'],
  [/^(\d+) chapters?$/, '$1 個章節'],
  [/^(\d+) chapters? · code$/, '$1 個章節 · 課本編號'],
  [/^See all (\d+) books$/, '查看全部 $1 本課本'],
  [/^(\d+) questions? to work on$/, '$1 條題目要處理'],
  [/^(pp?\. [\d–]+ · )?Not started yet$/, (m, pg) => `${pg ? pg.replace(/^pp?\. ([\d–]+) · $/, '第 $1 頁 · ') : ''}未開始`],
  [/^(pp?\. [\d–]+ · )?(\d+) questions? answered$/, (m, pg, n) => `${pg ? pg.replace(/^pp?\. ([\d–]+) · $/, '第 $1 頁 · ') : ''}已作答 ${n} 題`],
  [/^ · about (\$[\d.]+) per question made$/, ' · 每條題目約 $1'],
  [/^ · (\$[\d.]+) per answer marked$/, ' · 每次批改 $1'],
  [/^Per question: (.+) input · (.+) cache read · (.+) output$/, '每條題目：輸入 $1 · 快取讀取 $2 · 輸出 $3'],
  [/^Hi(?: (.+))?! Ask me how you’re doing, what to focus on, or for a study plan\.$/, (m, n) => `${n ? n + '，' : ''}你好！可以問我你的進度、應該集中溫習甚麼，或者請我幫你定溫習計劃。`],
  [/^(\d+) of (\d+) marks$/, '$2 分中得 $1 分'],
  [/^(\d+) right$/, '$1 題全對'], [/^(\d+) partly$/, '$1 題部分正確'], [/^(\d+) missed$/, '$1 題答錯'],
  [/^(.*?)(\d+) chapters · (\d+) questions( · uploaded)?$/, (m, pre, c, q, up) => `${pre}${c} 個章節 · ${q} 條題目${up ? ' · 自行上載' : ''}`],
  [/^(?:pp\. (\d+)–(\d+) · )?(?:(\d+) ready · (\d+) done|(New questions will be made))( · harder questions now| · more basics first)?$/, (m, a, b, r, d, nw, sh) =>
    `${a ? `第 ${a}–${b} 頁 · ` : ''}${nw ? '會編寫新題目' : `${r} 條可用 · 已做 ${d} 條`}${sh ? (sh.includes('harder') ? ' · 現在題目較深' : ' · 先做基礎題') : ''}`],
  [/^Start (\d+) questions · about (\d+) min$/, '開始 $1 題 · 約 $2 分鐘'],
  [/^Start mock exam · (\d+) min$/, '開始模擬考試 · $1 分鐘'],
  [/^Level (\d) · (Recall|Understand|Apply|Analyse \/ evaluate)$/, (m, n, l) => `程度 ${n} · ${EXACT[l]}`],
  [/^(MCQ|Graph MCQ|Short answer|Structured|Writing) · (\d+) marks?$/, (m, t, n) => `${{ MCQ: '多項選擇題', 'Graph MCQ': '圖表選擇題', 'Short answer': '短答題', Structured: '結構題', Writing: '寫作' }[t]} · ${n} 分`],
  [/^(\d+) marks?$/, '$1 分'],
  [/^Not quite\. The answer is ([A-D])\.$/, '不太對。答案是 $1。'],
  [/^No answer\. The answer is ([A-D])\.$/, '未有作答。答案是 $1。'],
  [/^(\d+) \/ (\d+) marks$/, '$1 / $2 分'],
  [/^Tick each point your answer makes(?: \(max (\d+)\))?:$/, (m, n) => `剔選你答案寫到的要點${n ? `（最多 ${n} 分）` : ''}：`],
  [/^Retry the (\d+) I missed$/, '重做答錯的 $1 題'],
  [/^(\d+) more on (this chapter|these chapters)$/, (m, n, w) => `${w === 'this chapter' ? '這一章' : '這些章節'}再多 ${n} 題`],
  [/^Drill my weak spots · (\d+) new questions$/, '操練我的弱項 · $1 條新題目'],
  [/^(.+) · done$/, '$1 · 完成'],
  [/^(.+) · stopped after (\d+)$/, '$1 · 做了 $2 題後停止'],
  [/^(Excellent work|Good, solid work|Getting there|Worth another go) · (\d+)%$/, (m, w, p) => `${EXACT[w]} · ${p}%`],
  [/^(\d+) questions? due today · about (\d+) min$/, '今日有 $1 題要溫習 · 約 $2 分鐘'],
  [/^All caught up\. Next review (tomorrow|in (\d+) days|in about a week|in (\d+) weeks)\.$/, (m, w, d, wk) =>
    `全部溫習完畢。下次溫習：${w === 'tomorrow' ? '明天' : d ? `${d} 日後` : wk ? `${wk} 星期後` : '約一星期後'}。`],
  [/^(\d+) of 7 days practised$/, '7 日中有 $1 日練習'],
  [/^↑ (\d+) from last week$/, '比上週 ↑ $1'],
  [/^↓ (\d+) from last week$/, '比上週 ↓ $1'],
  [/^All (\d+) chapters$/, '全部 $1 個章節'],
  [/^(\d+) MCQ · (\d+) written · (\d+) min$/, '$1 題選擇 · $2 題文字 · $3 分鐘'],
  [/^(\d+) min$/, '$1 分鐘'],
  [/^(\d+)h (\d+)m$/, '$1 小時 $2 分'],
  [/^(?:Section A: (\d+) multiple choice · )?(?:Section B: (\d+) written · )?Time: (\d+) min · Total: (\d+) marks$/, (m, a, b, t, tot) =>
    `${a ? `甲部：${a} 題多項選擇題 · ` : ''}${b ? `乙部：${b} 題文字題 · ` : ''}時間：${t} 分鐘 · 總分：${tot} 分`],
  [/^Score:\s*\/ (\d+)$/, '分數：　　／ $1'],
  [/^Section A: (\d+) multiple-choice questions$/, '甲部：$1 題多項選擇題'],
  [/^Only (\d+) questions could be prepared for these chapters\.$/, '這些章節只能準備 $1 條題目。'],
  [/^(\d+) of (\d+) questions ready\. New ones are written from your textbook and checked first, so a long paper can take a few minutes the first time\.$/,
    '已準備 $1 / $2 題。新題目會根據你的課本編寫並先經檢查，所以首次製作長試卷可能需時數分鐘。'],
  [/^From the PrepBuddy library · book code (.+)$/, '來自 PrepBuddy 課本庫 · 課本編號 $1'],
  [/^Made with PrepBuddy from (.+?)\.(.*) Questions are written and checked by AI\.$/, '由 PrepBuddy 根據《$1》製作。$2 題目由 AI 編寫及檢查。'],
  [/^Worksheet (PB-[A-Z0-9]{4})$/, '工作紙 $1'],
  [/^Worksheet:$/, '工作紙編號：'],
  [/^Made for (.+) · (PB-[A-Z0-9]{4})$/, '$1 專用 · $2'],
  [/^Made for$/, ''],
  [/^Get marked: open PrepBuddy › Mark a printed worksheet › (PB-[A-Z0-9]{4})$/, '批改：打開 PrepBuddy › 批改已列印的工作紙 › $1'],
  [/^· (\d+) questions( · Marked: .+)?$/, (m, n, mk) => `· ${n} 條題目${mk ? ' · 已批改：' + mk.replace(' · Marked: ', '') : ''}`],
  [/^Source: (.+)$/, '來源：$1'],
  [/^Uploaded by you · (\d+) pages · chapters found from (.+)$/, (m, n, how) =>
    `自行上載 · ${n} 頁 · 章節來自${how.startsWith('the book') ? '課本書籤' : how.startsWith('numbered') ? '編號標題' : '每 8 頁一節（找不到標題）'}`],
  [/^(\d+) practice questions?$/, '$1 條練習題目'],
  [/^your scores on (\d+) questions?, and their spaced-review schedule$/, '你在 $1 條題目的分數及其間隔溫習時間表'],
  [/^(\d+) answers? in your progress history \(used for parent reports\)$/, '進度紀錄中的 $1 個作答（用於家長報告）'],
  [/^This can't be undone\. (.*)$/, (m, rest) => `此操作無法復原。${EXACT[rest] || rest}`],
  [/^(\d+) chapters · (?:(\d+) questions ready · )?code$/, (m, c, q) => `${c} 個章節 · ${q ? `${q} 條題目已準備 · ` : ''}編號`],
  [/^No textbook matches “(.*)”\.$/, '找不到符合「$1」的課本。'],
  [/^Added (\d+) chapters$/, '已加入 $1 個章節'],
  [/^Page (\d+) of (\d+)$/, '第 $1 / $2 頁'],
  [/^Found (\d+) chapters\. Saving…$/, '找到 $1 個章節，正在儲存…'],
  [/^(\d+) questions to work on$/, '$1 題需要加強'],
  [/^Weak topics · (.+)$/, '弱項 · $1'],
  [/^Part (\d+)$/, '第 $1 部分'],
  [/^(\d+) cards? needed another go\. Going through them again helps them stick\.$/, '有 $1 張需要再溫習。再做一次會記得更牢。'],
  [/^Go through the (\d+) I missed$/, '再溫習未記得的 $1 張'],
  [/^Saving diagrams (\d+) of (\d+)$/, '正在儲存圖表 $1 / $2'],
  [/^To get right \((\d+)\)$/, '待答對（$1）'],
  [/^Mastered \((\d+)\)$/, '已掌握（$1）'],
  [/^Redo these (\d+)$/, '重做這 $1 題'],
  [/^Redo all (\d+)$/, '重做全部 $1 題'],
  [/^(\d+) questions? to get right$/, '$1 題待答對'],
  [/^(\d+) words$/, '$1 字'],
  [/^Marked on (.+)\.$/, '評分範疇：$1。'],
  [/^Hidden \((\d+)\)$/, '已隱藏（$1）'],
  [/^Uploaded by you · (\d+) pages · chapters found from the contents page and headings, checked by AI$/, '自行上載 · $1 頁 · 章節根據目錄及標題找出，並經 AI 檢查'],
  [/^Review (\d+) questions?$/, '溫習 $1 條題目'],
  [/^About (\d+) min · keeps what you learned fresh$/, '約 $1 分鐘 · 幫你記牢所學'],
  [/^Fix (\d+) mistakes?$/, '改正 $1 條錯題'],
  [/^Keep going · scored (\d+)%$/, '繼續努力 · 得分 $1%'],
  [/^Next review (tomorrow|in (\d+) days|in about a week|in (\d+) weeks)$/, (m, w, d, wk) => `下次溫習：${w === 'tomorrow' ? '明天' : d ? `${d} 日後` : wk ? `${wk} 星期後` : '約一星期後'}`],
  [/^(\d+)% to go\. Here’s what will get you there:$/, '還差 $1%。這樣做可以達標：'],
  [/^Review (\d+) questions? in (.+)$/, '溫習「$2」的 $1 條題目'],
  [/^Practise (\d+) more questions? in (.+)$/, '在「$2」再練習 $1 題'],
  [/^Try harder questions in (.+)$/, '在「$1」挑戰較深的題目'],
  [/^Get (\d+) questions? right in (.+)$/, '把「$2」的 $1 題答對'],
  [/^(\d+)% mastered$/, '已掌握 $1%'],
  [/^Get more questions right in (.+)$/, '在「$1」答對更多題目'],
  [/^Practise the parts of (.+) you haven’t covered yet$/, '練習「$1」中未涵蓋的部分'],
  [/^Get an (analyse|apply) question right in (.+)$/, (m, k, t) => `在「${t}」答對一條${k === 'analyse' ? '分析' : '應用'}題`],
  [/^Get full marks on (\d+) written questions? in (.+)$/, '在「$2」的 $1 條文字題取得滿分'],
  [/^Fix (\d+) mistakes? in (.+)$/, '改正「$2」的 $1 條錯題'],
  [/^Come back for reviews over the next few days to prove you remember (.+)$/, '未來幾天回來溫習，證明你記得「$1」'],
  [/^Pass a chapter test on (.+) \(80% or more\)$/, '通過「$1」的章節測驗（80% 或以上）'],
  [/^Pass another chapter test on (.+) on a different day$/, '在另一天再次通過「$1」的章節測驗'],
  [/^(\d+) min · pass mark 80%$/, '$1 分鐘 · 合格分數 80%'],
  [/^(\d+)%$/, '$1%'],
  [/^Adding… (\d+)%$/, '加入中… $1%'],
  [/^Chapter (\d+)$/, '第 $1 章'],
  [/^(\d+) sections( · (\d+) ticked)?$/, (m, n, x, k) => `${n} 節${k ? ` · 已剔 ${k} 節` : ''}`],
  [/^· (\d+) chapters? ticked$/, '· 已剔 $1 章'],
  [/^Tick all of (.+)$/, '剔選整個$1'],
  [/^(\d+) chapters$/, '$1 個章節'],
];

export let LANG = 'en';
const KEY = 'prepbuddy.ui';
const HTML_LANG = { zh: 'zh-HK', fr: 'fr', ja: 'ja', en: 'en' };
export const LOCALE = () => ({ zh: 'zh-HK', fr: 'fr-FR', ja: 'ja-JP' }[LANG] || 'en-GB');

export function initLang() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  const pl = navigator.languages || [navigator.language || ''];
  // 14 Dec 2026: the phone's first language decides (a browser set to English with Chinese second was opening in Chinese)
  const phone = /^zh/i.test(pl[0] || '') ? 'zh' : /^fr/i.test(pl[0] || '') ? 'fr' : /^ja/i.test(pl[0] || '') ? 'ja' : 'en';
  LANG = HTML_LANG[saved] ? saved : phone;
  document.documentElement.lang = HTML_LANG[LANG];
  loadAuto();
  return LANG;
}

export function setLang(l) {
  LANG = l;
  try { localStorage.setItem(KEY, l); } catch (e) {}
  document.documentElement.lang = HTML_LANG[l] || 'en';
  loadAuto();
}

/* ---------- French and Japanese ----------
   Screens are written in English (with Chinese inline), so for French and Japanese the English text is swapped as it
   appears: first from the built-in list below, then from translations the AI made earlier on this device. Anything new
   is sent to the AI in small batches (numbers are replaced by {0}, {1}… so "Review 5 questions" and "Review 6 questions"
   share one translation), and the screen updates when it comes back. */
const SEED = {
  fr: { "Lesson done!": "Leçon terminée !", "Quick checks: {0} of {1} right first time": "Mini-quiz : {0} sur {1} réussis du premier coup", "Remember": "À retenir", "Key words": "Mots clés", "Key words dictation": "Dictée des mots clés", "Practise this chapter now": "M’entraîner sur ce chapitre", "Go through it again": "Refaire la leçon", "Back to the chapter": "Retour au chapitre", "Do the writing task": "Faire l’exercice d’écriture", "Start the lesson": "Commencer la leçon", "{0} short steps, each with an example and a quick check. About {1} minutes.": "{0} petites étapes, chacune avec un exemple et un mini-quiz. Environ {1} minutes.", "Step {0} of {1}": "Étape {0} sur {1}", "Example": "Exemple", "Quick check": "Mini-quiz", "Yes!": "Bravo !", "Not quite.": "Pas tout à fait.", "Answer the quick check to go on.": "Réponds au mini-quiz pour continuer.", "Stuck? Ask Buddy for a hint": "Bloqué ? Demande un indice à Buddy", "Finish": "Terminer", "Your tutor for this lesson": "Ton prof pour cette leçon", "Ask Buddy anything about this…": "Pose ta question à Buddy…", "Explain this another way": "Explique-moi autrement", "Give me another example": "Donne-moi un autre exemple", "Help me with the quick check": "Aide-moi pour le mini-quiz", "Why is that the answer?": "Pourquoi c’est la bonne réponse ?", "What will I learn?": "Qu’est-ce que je vais apprendre ?", "Why does this matter?": "À quoi ça sert ?", "What should I remember most?": "Qu’est-ce qui est le plus important ?", "Ask me a question to test me": "Pose-moi une question", "Getting your lesson ready…": "Ta leçon se prépare…", "Buddy is reading the chapter and planning how to teach it. This takes up to a minute the first time.": "Buddy lit le chapitre et prépare sa leçon. La première fois, cela peut prendre jusqu’à une minute.", "Couldn’t make the lesson": "Impossible de préparer la leçon", "Try again": "Réessayer", "You seem to be offline.": "Tu sembles hors ligne.", "Buddy is not available right now.": "Buddy n’est pas disponible pour le moment.", "Picking up where you left off: step {0}": "On reprend là où tu t’étais arrêté : étape {0}", "I’m right here while you learn. If something doesn’t make sense, ask me: I can explain it another way, give you a new example, or help with the quick check.": "Je suis là pendant ta leçon. Si tu ne comprends pas quelque chose, demande-moi : je peux expliquer autrement, donner un autre exemple ou t’aider pour le mini-quiz.", "Today": "Aujourd’hui", "Books": "Livres", "Practice": "Exercices", "Progress": "Progrès", "Settings": "Réglages", "Back": "Retour", "Next": "Suivant", "Start": "Commencer", "Close": "Fermer", "Continue": "Continuer", "Leave": "Quitter", "Keep going": "Continuer", "Cancel": "Annuler", "Save": "Enregistrer", "Done": "Terminé", "Delete": "Supprimer", "Edit": "Modifier", "Skip": "Passer", "Practise": "S’entraîner", "Learn": "Apprendre", "Chapter": "Chapitre", "Chapters": "Chapitres", "Language": "Langue", "Today’s mission": "Mission du jour", "School tests": "Contrôles à l’école", "+ Add a test": "+ Ajouter un contrôle", "Lesson in progress": "Leçon en cours", "Leave this lesson?": "Quitter cette leçon ?", "Your place is saved. You can carry on from Today.": "Ta progression est enregistrée. Tu peux reprendre depuis Aujourd’hui.", "Keep learning": "Continuer la leçon", "Mistake book": "Carnet d’erreurs", "Add a textbook": "Ajouter un manuel", "My textbooks": "Mes manuels", "Ask Buddy": "Demander à Buddy", "Check my answer": "Vérifier ma réponse", "Next question": "Question suivante", "I don’t get it": "Je ne comprends pas", "Results": "Résultats", "Find your level": "Trouve ton niveau", "About your child": "À propos de votre enfant", "For parents": "Pour les parents", "Reading voice": "Voix de lecture", "Time today:": "Temps aujourd’hui :", "Also for tonight": "Aussi pour ce soir", "Snap homework": "Photographier les devoirs", "Write": "Écrire", "Speaking": "Oral", "Writing": "Écriture", "Flashcards": "Cartes mémoire", "Revision notes": "Fiches de révision", "Mock exam": "Examen blanc", "Chapter test": "Contrôle du chapitre", "Good morning": "Bonjour", "Good afternoon": "Bon après-midi", "Good evening": "Bonsoir", "Am I ready?": "Suis-je prêt ?", "Why PrepBuddy?": "Pourquoi PrepBuddy ?", "Plans": "Formules", "Privacy": "Confidentialité", "Report a problem": "Signaler un problème", "Answer": "Réponse", "You chose": "Tu as choisi", "Marks were for": "Points attendus", "Your answers": "Tes réponses" },
  ja: { "Lesson done!": "レッスン完了！", "Quick checks: {0} of {1} right first time": "ミニテスト：{1}問中{0}問、1回目で正解", "Remember": "ここがポイント", "Key words": "大事な単語", "Key words dictation": "大事な単語の書き取り", "Practise this chapter now": "この章の問題を解いてみる", "Go through it again": "もう一度レッスンを受ける", "Back to the chapter": "章のページにもどる", "Do the writing task": "作文に取り組む", "Start the lesson": "レッスンをはじめる", "{0} short steps, each with an example and a quick check. About {1} minutes.": "全{0}ステップ。各ステップに例とミニテストがあります。約{1}分。", "Step {0} of {1}": "ステップ {0} / {1}", "Example": "例", "Quick check": "ミニテスト", "Yes!": "正解！", "Not quite.": "おしい！", "Answer the quick check to go on.": "ミニテストに答えると、次に進めます。", "Stuck? Ask Buddy for a hint": "わからないときは Buddy にヒントを聞こう", "Finish": "おわる", "Next": "次へ", "Back": "もどる", "Ask Buddy": "Buddy に聞く", "Your tutor for this lesson": "このレッスンの先生", "Ask Buddy anything about this…": "このレッスンについて Buddy に聞いてみよう…", "Explain this another way": "別の言い方で説明して", "Give me another example": "ほかの例を見せて", "Help me with the quick check": "ミニテストのヒントがほしい", "Why is that the answer?": "どうしてこれが答えなの？", "What will I learn?": "何を学ぶの？", "Why does this matter?": "これを学ぶと何に役立つの？", "What should I remember most?": "一番大事なことは何？", "Ask me a question to test me": "問題を出して", "Getting your lesson ready…": "レッスンを準備しています…", "Buddy is reading the chapter and planning how to teach it. This takes up to a minute the first time.": "Buddy が章を読んで、教え方を考えています。初回は1分ほどかかります。", "Couldn’t make the lesson": "レッスンを作れませんでした", "Try again": "もう一度ためす", "You seem to be offline.": "インターネットにつながっていないようです。", "Buddy is not available right now.": "Buddy は今お返事できません。", "Picking up where you left off: step {0}": "前回のつづき（ステップ {0}）から再開します", "I’m right here while you learn. If something doesn’t make sense, ask me: I can explain it another way, give you a new example, or help with the quick check.": "レッスン中はいつでも聞いてね。わからないところは、別の言い方で説明したり、ほかの例を出したり、ミニテストのヒントを出したりできるよ。", "Leave this lesson?": "レッスンを中断しますか？", "Your place is saved. You can carry on from Today.": "ここまでの進み具合は保存されます。「きょう」からつづきができます。", "Keep learning": "レッスンをつづける", "Lesson in progress": "とちゅうのレッスン", "Today": "きょう", "Books": "本", "Practice": "練習", "Progress": "記録", "Settings": "設定", "Start": "はじめる", "Close": "閉じる", "Continue": "つづける", "Leave": "やめる", "Keep going": "つづける", "Cancel": "キャンセル", "Save": "保存", "Done": "完了", "Delete": "削除", "Edit": "編集", "Skip": "スキップ", "Practise": "練習する", "Learn": "学ぶ", "Chapter": "章", "Chapters": "章", "Language": "言語", "Today’s mission": "きょうのミッション", "School tests": "学校のテスト", "+ Add a test": "+ テストを追加", "Mistake book": "まちがいノート", "Add a textbook": "教科書を追加", "My textbooks": "自分の教科書", "Check my answer": "答え合わせ", "Next question": "次の問題", "I don’t get it": "わからない", "Results": "結果", "Find your level": "レベルチェック", "About your child": "お子さまについて", "For parents": "保護者の方へ", "Reading voice": "読み上げの声", "Time today:": "きょうの時間：", "Also for tonight": "今夜できること", "Snap homework": "宿題を撮る", "Write": "書く", "Speaking": "スピーキング", "Writing": "作文", "Flashcards": "単語カード", "Revision notes": "まとめノート", "Mock exam": "模擬テスト", "Chapter test": "章のテスト", "Good morning": "おはよう", "Good afternoon": "こんにちは", "Good evening": "こんばんは", "Am I ready?": "準備はできてる？", "Why PrepBuddy?": "PrepBuddy とは？", "Plans": "プラン", "Privacy": "プライバシー", "Report a problem": "問題を報告", "Answer": "答え", "You chose": "あなたが選んだ答え", "Marks were for": "採点のポイント", "Your answers": "あなたの答え" },
};
let AUTO = {}, VALS = new Set();
// v2 (16 Nov): screens re-translated with the better translator, so older, more literal translations are dropped.
const autoKey = () => `${KEY}.${LANG}.v2`;
function loadAuto() {
  AUTO = {}; VALS = new Set(); PEND.clear();
  if (!SEED[LANG]) return;
  try { AUTO = JSON.parse(localStorage.getItem(autoKey()) || '{}') || {}; } catch (e) { AUTO = {}; }
  Object.assign(AUTO, SEED[LANG]);
  Object.values(AUTO).forEach((v) => VALS.add(v.trim()));
}
function saveAuto() {
  const mine = {}; for (const [k, v] of Object.entries(AUTO)) if (!SEED[LANG] || SEED[LANG][k] !== v) mine[k] = v;
  try { localStorage.setItem(autoKey(), JSON.stringify(mine)); } catch (e) { /* storage full: keep this session's copy */ }
}
// "Review 5 questions in 2 days" → ["Review {0} questions in {1} days", ["5", "2"]]
const NUM = /\d+(?:[.,:]\d+)?/g;
const toTemplate = (t) => { const nums = []; const k = t.replace(NUM, (m) => `{${nums.push(m) - 1}}`); return [k, nums]; };
const fill = (tpl, nums) => tpl.replace(/\{(\d+)\}/g, (m, i) => (nums[+i] !== undefined ? nums[+i] : m));
let translator = null, timer = 0, busy = false, coolUntil = 0, fails = 0;
const MISS = new Map(); // strings the AI skipped: asked again at most twice
const PEND = new Set();
// app.js supplies the call to the server (it holds the access code).
export function setTranslator(fn) { translator = fn; }
function queue(k) {
  if (!translator || PEND.has(k) || PEND.size > 400 || (MISS.get(k) || 0) >= 2) return;
  PEND.add(k); clearTimeout(timer); timer = setTimeout(flush, 350);
}
async function flush() {
  if (busy || !PEND.size || Date.now() < coolUntil) { if (PEND.size && !busy) timer = setTimeout(flush, Math.max(500, coolUntil - Date.now())); return; }
  busy = true;
  const lang = LANG, batch = [...PEND].slice(0, 40);
  try {
    const out = await translator(lang, batch, (document.querySelector('main') || {}).dataset ? (document.querySelector('main').dataset.view || '') : '');
    if (lang === LANG) {
      batch.forEach((k, i) => { const v = out[i]; if (typeof v === 'string' && v.trim()) { AUTO[k] = v; VALS.add(v.trim()); PEND.delete(k); } else { PEND.delete(k); MISS.set(k, (MISS.get(k) || 0) + 1); } });
      saveAuto(); fails = 0;
      translateTree(document.body);
    }
  } catch (e) { batch.forEach((k) => PEND.delete(k)); fails++; coolUntil = Date.now() + Math.min(60000, 3000 * fails); try { console.warn('[PrepBuddy] screen translation failed', e && e.message); } catch (e2) {} }
  busy = false;
  if (PEND.size) timer = setTimeout(flush, 50);
}
function trAuto(text) {
  const t = text.trim();
  if (t.length < 2 || t.length > 700 || !/[A-Za-z]{2}/.test(t) || VALS.has(t)) return null;
  if (/^[A-Z0-9][A-Z0-9-]{3,}$/.test(t) || /^https?:|@/.test(t)) return null; // codes, links, emails
  if (Object.prototype.hasOwnProperty.call(AUTO, t)) return text.replace(t, AUTO[t]);
  // "Start the lesson →", "‹ Back", "+ Add a test": look up the words without the arrows and symbols around them.
  const edge = t.match(/^([+→›‹←✓✗·•\s]*)(.*?)([\s→›‹←✓]*)$/);
  if (edge && (edge[1] || edge[3]) && edge[2] && Object.prototype.hasOwnProperty.call(AUTO, edge[2])) { const v = edge[1] + AUTO[edge[2]] + edge[3]; VALS.add(v.trim()); return text.replace(t, v); }
  const [k, nums] = toTemplate(t);
  if (Object.prototype.hasOwnProperty.call(AUTO, k)) { const v = fill(AUTO[k], nums); VALS.add(v.trim()); return text.replace(t, v); }
  queue(k);
  return null;
}

export function tr(text) {
  if (SEED[LANG]) return trAuto(text);
  if (LANG !== 'zh') return null;
  const t = text.trim();
  if (!t || !/[A-Za-z]/.test(t)) return null;
  if (Object.prototype.hasOwnProperty.call(EXACT, t)) return text.replace(t, EXACT[t]);
  for (const [re, rep] of PATTERNS) {
    if (re.test(t)) return text.replace(t, t.replace(re, rep));
  }
  return null;
}

const ATTRS = ['placeholder', 'aria-label', 'title'];
// Book content and questions: never translate.
const RAW = '.stemblock, [data-raw], .point > span:last-child, .marker, .fml, .terms, .stem, p.q, .pstem, .opt, .gcap, .expl, .src, .popts, .ph > span:first-child, .ppart > span:first-child, .pk ul, .pexp, table.data, textarea';
// French and Japanese: whole screens marked data-raw (they carry their own Chinese) are still translated, so only real
// content is kept as written: questions, the textbook, lessons, Buddy's replies, the child's writing and word lists.
const RAW_FJ = RAW.replace('[data-raw], ', '').replace(', table.data', '') + ', [data-keep], [lang]:not(html), .tmsg:not(.tmsg-ui), .ln-x, .ln-q, .ln-opt, .ln-sum li, .ln-start h1, .ln-card h2, .ln-script, .nbody, .ntitle, .ffront, .fback, .wtext, .readtxt, .rtext, .mq-text, .improve, .etitle, .sp-ex p, .sp-sample p, .sp-trx, .sp-phr, .wr-essay, .wr-ptext, .wr-corr, .wr-fixes, .wr-crit p, .wr-sum, .hw-qx, .katex, code, input, select, table.data td';
const isRaw = (n) => { const el = n.nodeType === 1 ? n : n.parentElement; return !!(el && el.closest && el.closest(SEED[LANG] ? RAW_FJ : RAW)); };
export function translateTree(root) {
  if (LANG === 'en' || !root) return;
  if (root.nodeType === 3) { if (isRaw(root)) return; const x = tr(root.nodeValue); if (x !== null && x !== root.nodeValue) root.nodeValue = x; return; }
  if (root.nodeType !== 1) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) { if (isRaw(n)) continue; const x = tr(n.nodeValue); if (x !== null && x !== n.nodeValue) n.nodeValue = x; }
  const els = [root, ...root.querySelectorAll('[placeholder],[aria-label],[title]')];
  for (const el of els) for (const a of ATTRS) {
    if (!el.hasAttribute || !el.hasAttribute(a) || (a === 'title' && isRaw(el))) continue;
    const x = tr(el.getAttribute(a));
    if (x !== null) el.setAttribute(a, x);
  }
}

// Translate everything already on screen and anything added later.
export function watch(root = document.body) {
  translateTree(root);
  new MutationObserver((muts) => {
    if (LANG === 'en') return;
    for (const m of muts) {
      if (m.type === 'characterData') translateTree(m.target);
      m.addedNodes.forEach((n) => translateTree(n));
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
