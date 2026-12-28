// Official @bibleproject and @SpokenGospel YouTube IDs verified with YouTube oEmbed.
// Stable slugs also identify saved and watched videos.
// References use the app's English chapter keys, independent of the translation.
// A bare book covers every chapter. Semicolons separate passages.
window.BSBVideoCatalog = (() => {
  const videos = [];
  const chapters = new Map();
  const days = new WeakMap();

  const providers = {
    bibleproject: {
      id: "bibleproject",
      name: "BibleProject",
      url: "https://bibleproject.com/",
      channelUrl: "https://www.youtube.com/@bibleproject",
      channelLabel: "BibleProject’s YouTube channel",
      pageLabel: video => (video.episode ? "Original study" : "BibleProject page"),
      pageUrl: video => `https://bibleproject.com/videos/${video.id}/`,
      overviewLabel: "Book overview",
    },
    spokengospel: {
      id: "spokengospel",
      name: "Spoken Gospel",
      url: "https://www.spokengospel.com/",
      channelUrl: "https://www.youtube.com/@SpokenGospel",
      channelLabel: "Spoken Gospel’s YouTube channel",
      pageLabel: () => "Spoken Gospel page",
      pageUrl: video => `https://www.spokengospel.com/books/${video.pageSlug}`,
      overviewLabel: "Book introduction",
    },
  };

  // BibleProject publishes some shorter Matthew studies together on YouTube.
  const episodes = {
    KUil1m3P2iI: "How Can You Know What’s Right? Here’s What Jesus Thought.",
    okFibMvn3t0: "Why Jesus Connected Anger with Murder and Lust with Adultery",
    "3EkD-alQhT8": "What Does Peace Cost?",
    wCo2LN7E6bo: "How to Spot Religious Hypocrisy in Yourself",
    PqEiqCuIsvw: "Why Sharing Your Wisdom Isn’t Always Wise",
    "0iJ1-_nH47c": "Jesus Explains What the Path to True Life is Like",
  };

  function add(category, rows, provider = "bibleproject") {
    for (const [id, youtube, duration, passages, title, pageSlug] of rows) {
      const video = {
        id,
        youtube,
        duration,
        category,
        passages,
        provider,
        episode: provider === "bibleproject" ? episodes[youtube] : undefined,
        pageSlug,
        title: title || passages.replaceAll(";", " & ").replaceAll("-", "–"),
      };
      videos.push(video);
    }
  }

  add("Old Testament", [
    ["genesis-1-11", "GQI72THyO5I", "7:42", "Genesis 1-11"],
    ["genesis-12-50", "F4isSyennFo", "8:07", "Genesis 12-50"],
    ["exodus-1-18", "jH_aojNJM3E", "6:33", "Exodus 1-18"],
    ["exodus-19-40", "oNpTha80yyE", "6:27", "Exodus 19-40"],
    ["leviticus", "IJ-FekWUZzE", "8:17", "Leviticus"],
    ["numbers", "tp5MIrMZFqo", "6:51", "Numbers"],
    ["deuteronomy", "q5QEH9bH8AU", "7:49", "Deuteronomy"],
    ["joshua", "JqOqJlFF_eU", "8:48", "Joshua"],
    ["judges", "kOYy8iCfIJ4", "7:29", "Judges"],
    ["ruth", "0h1eoBeR4Jk", "7:12", "Ruth"],
    ["1-samuel", "QJOju5Dw0V0", "7:19", "1 Samuel"],
    ["2-samuel", "YvoWDXNDJgs", "5:57", "2 Samuel"],
    ["kings", "bVFW3wbi9pk", "8:51", "1 Kings;2 Kings"],
    ["chronicles", "HR7xaHv3Ias", "6:28", "1 Chronicles;2 Chronicles"],
    ["ezra-nehemiah", "MkETkRv9tG8", "8:36", "Ezra;Nehemiah"],
    ["esther", "JydNSlufRIs", "9:13", "Esther"],
    ["job", "xQwnH8th_fs", "10:58", "Job"],
    ["psalms", "j9phNEaPrv8", "9:00", "Psalm", "Psalms"],
    ["proverbs", "AzmYV8GNAIM", "8:07", "Proverbs"],
    ["ecclesiastes", "lrsQ1tc-2wk", "8:01", "Ecclesiastes"],
    ["song-songs", "4KC7xE4fgOw", "6:59", "Song of Songs"],
    ["isaiah-1-39", "d0A6Uchb1F8", "8:11", "Isaiah 1-39"],
    ["isaiah-40-66", "_TzdEPuqgQg", "8:06", "Isaiah 40-66"],
    ["jeremiah", "RSK36cHbrk0", "7:14", "Jeremiah"],
    ["lamentations", "p8GDFPdaQZQ", "7:17", "Lamentations"],
    ["ezekiel-1-33", "R-CIPu1nko8", "7:23", "Ezekiel 1-33"],
    ["ezekiel-34-48", "SDeCWW_Bnyw", "7:12", "Ezekiel 34-48"],
    ["daniel", "9cSC9uobtPM", "8:54", "Daniel"],
    ["hosea", "kE6SZ1ogOVU", "7:36", "Hosea"],
    ["joel", "zQLazbgz90c", "6:49", "Joel"],
    ["amos", "mGgWaPGpGz4", "7:12", "Amos"],
    ["obadiah", "i4ogCrEoG5s", "4:58", "Obadiah"],
    ["jonah", "dLIabZc0O4c", "9:01", "Jonah"],
    ["micah", "MFEUEcylwLc", "6:38", "Micah"],
    ["nahum", "Y30DanA5EhU", "5:07", "Nahum"],
    ["habakkuk", "OPMaRqGJPUU", "6:48", "Habakkuk"],
    ["zephaniah", "oFZknKPNvz8", "5:10", "Zephaniah"],
    ["haggai", "juPvv_xcX-U", "5:37", "Haggai"],
    ["zechariah", "_106IfO6Kc0", "8:10", "Zechariah"],
    ["malachi", "HPGShWZ4Jvk", "7:09", "Malachi"],
  ]);
  add("New Testament", [
    ["matthew-1-13", "3Dv4-n6OYGI", "8:15", "Matthew 1-13"],
    ["matthew-14-28", "GGCF3OPWN14", "7:11", "Matthew 14-28"],
    ["mark", "HGHqu9-DtXk", "9:32", "Mark"],
    ["luke-1-9", "XIb_dCIxzr0", "8:16", "Luke 1-9"],
    ["luke-10-24", "26z_KhwNdD8", "7:48", "Luke 10-24"],
    ["john-1-12", "G-2e9mMf7E8", "8:46", "John 1-12"],
    ["john-13-21", "RUfh_wOsauk", "8:32", "John 13-21"],
    ["acts-1-12", "CGbNw855ksw", "8:15", "Acts 1-12"],
    ["acts-13-28", "Z-17KxpjL0Q", "8:04", "Acts 13-28"],
    ["romans-1-4", "ej_6dVdJSIU", "7:47", "Romans 1-4"],
    ["romans-5-16", "0SVTl4Xa5fY", "9:10", "Romans 5-16"],
    ["1-corinthians", "yiHf8klCCc4", "8:51", "1 Corinthians"],
    ["2-corinthians", "3lfPK2vfC54", "8:37", "2 Corinthians"],
    ["galatians", "vmx4UjRFp0M", "9:03", "Galatians"],
    ["ephesians", "Y71r-T98E2Q", "8:57", "Ephesians"],
    ["philippians", "oE9qqW1-BkU", "9:13", "Philippians"],
    ["colossians", "pXTXlDxQsvc", "9:16", "Colossians"],
    ["1-thessalonians", "No7Nq6IX23c", "7:18", "1 Thessalonians"],
    ["2-thessalonians", "kbPBDKOn1cc", "7:10", "2 Thessalonians"],
    ["1-timothy", "7RoqnGcEjcs", "9:16", "1 Timothy"],
    ["2-timothy", "urlvnxCaL00", "7:45", "2 Timothy"],
    ["titus", "PUEYCVXJM3k", "8:20", "Titus"],
    ["philemon", "aW9Q3Jt6Yvk", "6:39", "Philemon"],
    ["hebrews", "1fNWTZZwgbs", "8:16", "Hebrews"],
    ["james", "qn-hLHWwRYY", "8:02", "James"],
    ["1-peter", "WhP7AZQlzCg", "7:56", "1 Peter"],
    ["2-peter", "wWLv_ITyKYc", "8:02", "2 Peter"],
    ["1-3-john", "l3QkE6nKylM", "9:36", "1 John;2 John;3 John"],
    ["jude", "6UoCmakZmys", "7:45", "Jude"],
    ["revelation-1-11", "5nvVVcYD-0w", "11:49", "Revelation 1-11"],
    ["revelation-12-22", "QpnIrbq2bKo", "11:51", "Revelation 12-22"],
  ]);
  add("Visual Commentaries", [
    ["genesis-1", "afVN-7vY0KA", "7:31", "Genesis 1"],
    ["psalm-8", "d_-xvaK4wIw", "6:14", "Psalm 8"],
    ["psalm-148", "XgCrFl4Mc5Q", "6:36", "Psalm 148"],
    ["proverbs-8", "k8P-x34iYRE", "7:06", "Proverbs 8"],
    ["matthew-5-7-sermon-overview", "ajwehw_AT0s", "9:05", "Matthew 5-7", "Sermon on the Mount"],
    ["matthew-5-3-16-beatitudes", "s9246LGlngs", "10:13", "Matthew 5", "The Beatitudes"],
    ["matthew-5-17-20-righteousness-and-jesus-bible", "KUil1m3P2iI", "6:18", "Matthew 5", "Righteousness and Jesus’ Bible"],
    ["matthew-521-22-murder-and-contempt", "okFibMvn3t0", "3:13", "Matthew 5", "Murder and Contempt"],
    ["matthew-527-28-adultery-and-lust", "okFibMvn3t0", "2:07", "Matthew 5", "Adultery and Lust"],
    ["matthew-529-30-eye-and-hand-mutilation", "okFibMvn3t0", "2:47", "Matthew 5", "Eye and Hand Mutilation"],
    ["matthew-5-33-37-oaths", "3EkD-alQhT8", "3:00", "Matthew 5", "Oaths and Truth-Telling"],
    ["matthew-6-1-4-generosity-and-true-reward", "wCo2LN7E6bo", "4:16", "Matthew 6", "Generosity and the True Reward"],
    ["matthew-6-9-13-prayer-jesus", "3-YlqQfKkKk", "6:06", "Matthew 6", "The Prayer of Jesus"],
    ["matthew-619-23-true-wealth-and-generosity", "GpqOdHV3dmU", "5:37", "Matthew 6", "True Wealth and Generosity"],
    ["matthew-7-1-2-dont-judge", "PqEiqCuIsvw", "2:58", "Matthew 7", "Don’t Judge"],
    ["matthew-7-6-pearls-pigs", "PqEiqCuIsvw", "2:23", "Matthew 7", "Pearls Before Pigs"],
    ["matthew-7-12-golden-rule", "PqEiqCuIsvw", "2:51", "Matthew 7", "The Golden Rule"],
    ["matthew-7-24-27-two-houses", "0iJ1-_nH47c", "3:00", "Matthew 7", "The Two Houses"],
    ["john-1", "XgslCbXOOIE", "6:31", "John 1"],
  ]);
  add("Luke–Acts", [
    ["gospel-luke-1", "_OLezoUvOEQ", "4:18", "Luke 1-2", "The Birth of Jesus"],
    ["gospel-luke-2", "0k4GbvZUPuo", "5:08", "Luke 3-9", "The Baptism of Jesus"],
    ["gospel-luke-3", "jUCCUHurV0I", "4:30", "Luke 9-19", "The Prodigal Son"],
    ["gospel-luke-4", "_unHmAf7INk", "4:06", "Luke 19-23", "The Crucifixion of Jesus"],
    ["gospel-luke-5", "Vb24Lk1Oh5M", "4:59", "Luke 24", "The Resurrection of Jesus"],
    ["gospel-acts-1", "NDUnOhyqfC0", "5:52", "Acts 1-7", "Pentecost"],
    ["gospel-acts-2", "oiVAbkINtRU", "5:32", "Acts 8-12", "The Apostle Paul"],
    ["gospel-acts-3", "fglsbcGSr3A", "4:43", "Acts 13-20", "Paul’s Missionary Journeys"],
    ["gospel-acts-4", "FJsiwOB0Pvg", "4:50", "Acts 21-28", "Bound for Rome"],
  ]);
  add("Themes", [
    ["holy-spirit", "1_JMZNIWybs", "7:23", "Genesis 1;Numbers 11;Ezekiel 36-37;Joel 2;Luke 3;John 14-16;Acts 2;Acts 10;Romans 8;Galatians 5;1 Corinthians 12", "Spirit of God"],
    ["the-wilderness", "b54d_GhBthI", "6:01", "Exodus 16-17;Numbers 14;Deuteronomy 8;1 Kings 19;Isaiah 40;Matthew 4;Luke 4", "The Wilderness"],
    ["redemption", "uib2G8GkG60", "6:01", "Exodus 6;Leviticus 25;Ruth 3-4;Isaiah 43;Romans 3;Galatians 4;Ephesians 1", "Redemption"],
    ["the-exodus-way", "dYPlBq8ELvA", "5:25", "Exodus 12-15;Isaiah 43;Luke 9;1 Corinthians 10", "The Exodus Way"],
    ["the-mountain", "CxDIeoVz7_8", "3:10", "Genesis 22;Exodus 19;1 Kings 18-19;Isaiah 2;Matthew 17;Hebrews 12", "The Mountain"],
    ["chaos-dragon", "Nt08B4rm0qo", "4:09", "Job 41;Psalm 74;Isaiah 27;Revelation 12-13", "Chaos Dragon"],
    ["the-city", "5yZLFmVHfaw", "6:51", "Genesis 4;Genesis 11;Psalm 48;Jeremiah 29;Revelation 18;Revelation 21", "The City"],
    ["anointing", "-uPNMO-YA5E", "3:10", "Exodus 30;1 Samuel 10;1 Samuel 16;Psalm 23;Isaiah 61;Luke 4", "Anointing"],
    ["last-will-be-first", "n-UenIDevpI", "5:21", "Matthew 19-20;Mark 9-10;Luke 13-14;Philippians 2", "The Last Will Be First"],
    ["blessing-and-curse", "jQaeIJOA6J0", "5:54", "Genesis 3;Genesis 12;Deuteronomy 28-30;Psalm 1;Galatians 3", "Blessing and Curse"],
    ["eternal-life", "uCOycIMyJZM", "5:30", "John 3;John 6;John 10-11;John 17;Romans 6;1 John 5", "Eternal Life"],
    ["the-test", "sR4AT0LMJ5c", "6:17", "Genesis 3;Genesis 22;Exodus 16;Job 1-2;Matthew 4;James 1", "The Test"],
    ["water-of-life", "PgmAkM39Zt4", "4:45", "Genesis 2;Exodus 17;Psalm 42;Ezekiel 47;John 4;John 7;Revelation 22", "Water of Life"],
    ["tree-of-life", "TJLan-pJzfQ", "4:40", "Genesis 2-3;Proverbs 3;Proverbs 11;Revelation 2;Revelation 22", "Tree of Life"],
    ["sabbath-video", "PFTLvkB3JLM", "5:17", "Genesis 2;Exodus 16;Exodus 20;Leviticus 23;Deuteronomy 5;Mark 2-3;Hebrews 4", "Sabbath"],
    ["generosity", "bLRbr6VYM0k", "5:12", "Deuteronomy 15;Proverbs 11;Matthew 6;Luke 12;Acts 4;2 Corinthians 8-9", "Generosity"],
    ["temple", "wTnq6I3vUbU", "4:40", "Exodus 25;Exodus 40;1 Kings 6-8;Ezra 3;John 2;1 Corinthians 3;1 Corinthians 6;Ephesians 2;Revelation 21", "Temple"],
    ["son-of-man", "z6cWEcqxhlI", "5:51", "Daniel 7;Matthew 24-26;Mark 14;Luke 21;Revelation 1", "Son of Man"],
    ["the-way-of-the-exile", "XzWpa0gcPyo", "5:20", "Jeremiah 29;Daniel 1;Daniel 3;Daniel 6;1 Peter 1-2", "The Way of the Exile"],
    ["exile", "xSua9_WhQFE", "4:52", "Genesis 3;2 Kings 24-25;2 Chronicles 36;Ezra 1;Psalm 137;Lamentations 1;Ezekiel 1", "Exile"],
    ["justice", "A14THPoc4-4", "5:55", "Deuteronomy 16;Psalm 82;Proverbs 31;Isaiah 1;Amos 5;Micah 6;James 2", "Justice"],
    ["public-reading-scripture", "BO1Y9XyWKTw", "3:08", "Deuteronomy 31;Joshua 8;Nehemiah 8;Luke 4;1 Timothy 4", "Public Reading of Scripture"],
    ["day-of-the-lord", "tEBc2gSSW04", "5:46", "Isaiah 13;Joel 2;Amos 5;Zephaniah 1;1 Thessalonians 5;2 Peter 3", "Day of the Lord"],
    ["image-of-god", "YbipxLDtY8c", "5:19", "Genesis 1;Genesis 5;Genesis 9;Psalm 8;Colossians 1;James 3", "Image of God"],
    ["gospel-kingdom", "xmFPS0f-kzs", "4:50", "Isaiah 52;Matthew 4-5;Matthew 13;Mark 1;Luke 4;Acts 28", "Gospel of the Kingdom"],
    ["law", "3BGO9Mmd_cU", "5:32", "Exodus 20-23;Deuteronomy 5-6;Psalm 119;Matthew 5;Romans 7;Galatians 3", "The Law"],
    ["sacrifice-and-atonement", "G_OlRWGLdnw", "6:04", "Genesis 22;Exodus 12;Leviticus 1-7;Leviticus 16;Isaiah 53;John 1;Romans 3;Hebrews 9-10", "Sacrifice and Atonement"],
    ["holiness", "l9vn5UvsHvM", "5:59", "Exodus 3;Leviticus 10;Leviticus 19;Isaiah 6;Ezekiel 47;1 Peter 1", "Holiness"],
    ["covenants", "6v4jKkFj3TI", "5:26", "Genesis 9;Genesis 12;Genesis 15;Genesis 17;Exodus 19;Exodus 24;2 Samuel 7;Jeremiah 31;Luke 22;Hebrews 8", "Covenants"],
    ["messiah", "3dEh25pduQ8", "5:16", "Genesis 3;2 Samuel 7;Psalm 2;Isaiah 9;Isaiah 11;Micah 5;Matthew 1-2;Mark 8;John 20", "The Messiah"],
    ["heaven-and-earth", "Zy2AQlK6C5k", "5:59", "Genesis 1-2;Isaiah 65-66;Matthew 6;Colossians 1;Revelation 21-22", "Heaven & Earth"],
  ]);
  add("How to Read the Bible", [
    ["what-is-bible", "ak06MSETeo4", "5:15", "2 Timothy 3", "What Is the Bible?"],
    ["the-story-of-the-bible", "7_CGP-12AE0", "5:17", "Genesis 1;Luke 24;Revelation 22", "The Story of the Bible"],
    ["literary-styles-bible", "oUXJ8Owes8E", "4:48", "Luke 1", "Literary Styles"],
    ["bible-jewish-meditation-literature-h2r", "VhmlJBUIoLk", "4:10", "Psalm 1;Psalm 119", "Ancient Jewish Meditation Literature"],
    ["plot-biblical-narrative", "dLFCE8z__hw", "4:54", "Ruth 1", "Plot"],
    ["character-biblical-narrative", "0EQDGax19xk", "5:03", "Genesis 37", "Character"],
    ["setting-biblical-narrative", "7FuT8WtoAK0", "5:25", "Exodus 1", "Setting"],
    ["design-patterns-biblical-narrative", "rkqsQpck8YU", "5:26", "Genesis 6", "Design Patterns"],
    ["art-biblical-poetry", "q9yp1ZXbsEg", "4:55", "Psalm 19;Psalm 100;Lamentations 3", "Poetry"],
    ["metaphor-biblical-poetry", "L9W5afjndtU", "4:57", "Psalm 23;Psalm 42;Song of Songs 2", "Poetic Metaphor"],
    ["book-of-psalms", "dpny22k_7uk", "5:30", "Psalm 1;Psalm 150", "The Book of Psalms"],
    ["the-prophets", "edcqUu_BtN0", "5:18", "Isaiah 1;Jeremiah 1;Ezekiel 1;Hosea 1", "The Prophets"],
    ["reading-biblical-law", "Sew1kBIe-W0", "6:19", "Exodus 20;Leviticus 1;Deuteronomy 5", "Biblical Law"],
    ["books-solomon", "WJgt1vRkPbI", "5:27", "Proverbs 1;Ecclesiastes 1;Song of Songs 1", "The Books of Solomon"],
    ["how-to-read-gospel", "xrzq_X1NNaA", "5:38", "Matthew 1;Mark 1;Luke 1;John 1", "The Gospel"],
    ["how-to-read-the-bible-the-parables-of-jesus", "XX-aAg4_U2Q", "5:32", "Matthew 13;Matthew 25;Mark 4;Luke 10;Luke 15", "The Parables of Jesus"],
    ["new-testament-letters-epistles-historical-context", "GZuceW7eh5M", "5:11", "Romans 1;1 Corinthians 1;Philemon 1", "New Testament Letters: Historical Context"],
    ["new-testament-letters-literary-context", "ZPZ2uABVMKA", "5:19", "Ephesians 1;Philippians 1;James 1", "New Testament Letters: Literary Context"],
    ["apocalyptic-literature", "UNDX4tUdj1Y", "6:47", "Daniel 7;Zechariah 1;Revelation 1", "Apocalyptic Literature"],
  ]);
  add("Old Testament", [
    ["sg-genesis", "zIJBhEAIzj4", "11:11", "Genesis", undefined, "genesis"],
    ["sg-exodus", "TSNrwr6UFmo", "15:18", "Exodus", undefined, "exodus"],
    ["sg-leviticus", "9UKwweQFOec", "9:25", "Leviticus", undefined, "leviticus"],
    ["sg-numbers", "3PfJ14JcLwE", "9:01", "Numbers", undefined, "numbers"],
    ["sg-deuteronomy", "DfHlvrAKMoU", "7:31", "Deuteronomy", undefined, "deuteronomy"],
    ["sg-joshua", "TtgQDsPO2G4", "8:14", "Joshua", undefined, "joshua"],
    ["sg-judges", "IRvDm7PJsAc", "7:23", "Judges", undefined, "judges"],
    ["sg-ruth", "x-JKBeTpO6I", "9:14", "Ruth", undefined, "ruth"],
    ["sg-samuel", "I97PwEJ5Ok0", "11:49", "1 Samuel;2 Samuel", "1 & 2 Samuel", "samuel"],
    ["sg-kings", "kqRrBbYTfaE", "11:37", "1 Kings;2 Kings", "1 & 2 Kings", "kings"],
    ["sg-chronicles", "DsJ1TKOr5wA", "10:29", "1 Chronicles;2 Chronicles", "1 & 2 Chronicles", "1-2-chronicles"],
    ["sg-ezra-nehemiah", "bszz_ReGfXQ", "10:51", "Ezra;Nehemiah", "Ezra & Nehemiah", "ezra-nehemiah"],
    ["sg-esther", "JTEIBAC6DU4", "9:26", "Esther", undefined, "esther"],
    ["sg-job", "9Od6ABpCJrA", "10:44", "Job", undefined, "job"],
    ["sg-psalms", "L6NSw20AkJQ", "11:23", "Psalm", "Psalms", "psalms"],
    ["sg-proverbs", "JpEMDQsTy6k", "9:32", "Proverbs", undefined, "proverbs"],
    ["sg-ecclesiastes", "mCrtxkeQE_8", "9:06", "Ecclesiastes", undefined, "ecclesiastes"],
    ["sg-song-songs", "FH4kaV5D5dM", "9:14", "Song of Songs", undefined, "song-of-songs"],
    ["sg-isaiah", "4jfKdCEGwF0", "11:04", "Isaiah", undefined, "isaiah"],
    ["sg-jeremiah", "TVdLahnSY3o", "11:42", "Jeremiah", undefined, "jeremiah"],
    ["sg-lamentations", "ZjG3ys9DLcI", "8:08", "Lamentations", undefined, "lamentations"],
    ["sg-ezekiel", "EfIJsnuzHCk", "10:01", "Ezekiel", undefined, "ezekiel"],
    ["sg-daniel", "xtrK2GnZyVg", "8:56", "Daniel", undefined, "daniel"],
    ["sg-hosea", "rcgm96YYflk", "10:27", "Hosea", undefined, "hosea"],
    ["sg-joel", "Hag-esKhP_U", "11:04", "Joel", undefined, "joel"],
    ["sg-amos", "73ubNEt_DB0", "11:40", "Amos", undefined, "amos"],
    ["sg-obadiah", "9gR7F6L56C0", "9:27", "Obadiah", undefined, "obadiah"],
    ["sg-jonah", "GO3VbTkBHBQ", "12:31", "Jonah", undefined, "jonah"],
    ["sg-micah", "ok2VvP34Lw4", "9:45", "Micah", undefined, "micah"],
    ["sg-nahum", "8Udp9PWAYpQ", "7:20", "Nahum", undefined, "nahum"],
    ["sg-habakkuk", "zXasC09Gi34", "7:51", "Habakkuk", undefined, "habakkuk"],
    ["sg-zephaniah", "eENvjSouW9Y", "8:29", "Zephaniah", undefined, "zephaniah"],
    ["sg-haggai", "m4qH5zSqgpc", "8:23", "Haggai", undefined, "haggai"],
    ["sg-zechariah", "RCZCbeHdzTQ", "9:55", "Zechariah", undefined, "zechariah"],
    ["sg-malachi", "cglQ0KKr1Bw", "9:18", "Malachi", undefined, "malachi"],
  ], "spokengospel");
  add("New Testament", [
    ["sg-matthew", "F8QsCLwSMVM", "7:51", "Matthew", undefined, "matthew"],
    ["sg-mark", "ZBLKrNVffgo", "7:58", "Mark", undefined, "mark"],
    ["sg-luke", "4kMbN9bwgM8", "8:17", "Luke", undefined, "luke"],
    ["sg-john", "Vi2bfQlGY4w", "6:44", "John", undefined, "john"],
    ["sg-acts", "lnCAkeBido0", "8:50", "Acts", undefined, "acts"],
    ["sg-romans", "kPsSW4Q3o9o", "10:35", "Romans", undefined, "romans"],
    ["sg-1-corinthians", "0_LhiD-XNr0", "11:12", "1 Corinthians", undefined, "1corinthians"],
    ["sg-2-corinthians", "nmdsoTt_gv0", "8:41", "2 Corinthians", undefined, "2corinthians"],
    ["sg-galatians", "SnBQG07x0ow", "8:20", "Galatians", undefined, "galatians"],
    ["sg-ephesians", "oJUVc_fpA14", "7:02", "Ephesians", undefined, "ephesians"],
    ["sg-philippians", "mbtdp1LdeAQ", "8:08", "Philippians", undefined, "philippians"],
    ["sg-colossians", "EvR4tIZAw7Y", "7:44", "Colossians", undefined, "colossians"],
    ["sg-thessalonians", "Wb6Hhzl8Gyk", "8:02", "1 Thessalonians;2 Thessalonians", "1 & 2 Thessalonians", "thessalonians"],
    ["sg-timothy", "kr1YfYbSg94", "9:33", "1 Timothy;2 Timothy", "1 & 2 Timothy", "1-2-timothy"],
    ["sg-titus", "AmNUgBbmeKE", "9:32", "Titus", undefined, "titus"],
    ["sg-philemon", "uXdzpJqgRwk", "10:28", "Philemon", undefined, "philemon"],
    ["sg-hebrews", "Jssm1ZUDTW0", "9:10", "Hebrews", undefined, "hebrews"],
    ["sg-james", "ai7kRHaXjtI", "8:11", "James", undefined, "james"],
    ["sg-1-peter", "763lN1683rI", "8:06", "1 Peter", undefined, "1-peter"],
    ["sg-2-peter", "6aS82DAJcX0", "9:19", "2 Peter", undefined, "2-peter"],
    ["sg-letters-of-john", "V2qam7JV2as", "10:14", "1 John;2 John;3 John", "1, 2 & 3 John", "1-2-3-john"],
    ["sg-jude", "aU2OacXzgjk", "7:54", "Jude", undefined, "jude"],
    ["sg-revelation", "yb8IBvdFC2Y", "23:15", "Revelation", undefined, "revelation"],
  ], "spokengospel");

  // bookDefinitions is initialized by bible-app.js after this script loads.
  function forChapter(ref) {
    if (!chapters.size) {
      const lengths = new Map(bookDefinitions);
      for (const video of videos) {
        for (const passage of video.passages.split(";")) {
          const [, book, first, last] = /^(.+?)(?: (\d+)(?:-(\d+))?)?$/.exec(passage);
          const end = Number(last || first || lengths.get(book));
          if (!lengths.has(book) || end > lengths.get(book) || end < Number(first || 1)) {
            throw new Error(`Invalid video passage: ${passage}`);
          }
          for (let n = Number(first || 1); n <= end; n++) {
            const key = book + " " + n;
            if (!chapters.has(key)) chapters.set(key, []);
            chapters.get(key).push(video);
          }
        }
      }
    }
    return chapters.get(ref) || [];
  }

  // Follow the assigned order, including thematic and chronological plans.
  // Introduce each overview once. Offer at most one additional study per day,
  // preferring passage videos over themes. Other matches stay in the reader.
  function forDay(plan, index) {
    if (!days.has(plan)) {
      const seen = new Set();
      days.set(plan, plan.days.map(day => {
        const available = [...new Set(day.chapters.flatMap(forChapter))].filter(video => !seen.has(video));
        const selected = available.filter(isOverview);
        const study = available.find(video => ["Visual Commentaries", "Luke–Acts"].includes(video.category))
          || available.find(video => !isOverview(video));
        if (study && selected.length < 2) selected.push(study);
        selected.forEach(video => seen.add(video));
        return selected;
      }));
    }
    return days.get(plan)[index] || [];
  }

  const isOverview = video => video.category.endsWith("Testament");
  const providerFor = video => providers[video?.provider] || providers.bibleproject;
  const embedUrl = video => `https://www.youtube-nocookie.com/embed/${video.youtube}?playsinline=1&rel=0`;
  const thumbnailUrl = video => `https://i.ytimg.com/vi/${video.youtube}/mqdefault.jpg`;
  return { videos, providers, providerFor, forChapter, forDay, isOverview, embedUrl, thumbnailUrl };
})();
