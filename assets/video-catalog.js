// Official @bibleproject, @StreetlightsBible, and @SpokenGospel YouTube IDs verified with YouTube oEmbed.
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
      pageLabel: video => (video.coCreator ? "Streetlights channel" : video.playlist ? "YouTube playlist" : video.channelLink ? "BibleProject channel" : "BibleProject page"),
      pageUrl: video => video.coCreator ? "https://www.youtube.com/@StreetlightsBible" : video.playlist
        ? `https://www.youtube.com/playlist?list=${video.playlist}`
        : video.channelLink
          ? "https://www.youtube.com/@bibleproject"
          : `https://bibleproject.com/videos/${video.pageSlug || video.id}/`,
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

  // Former Matthew study IDs share one playable episode. Keep their titles
  // searchable and their device-local saved and watched flags recoverable.
  const formerStudies = {
    "wisdom-underneath-laws": {
      "matthew-521-22-murder-and-contempt": "Murder and Contempt",
      "matthew-527-28-adultery-and-lust": "Adultery and Lust",
      "matthew-529-30-eye-and-hand-mutilation": "Eye and Hand Mutilation"
    },
    "wisdom-within-laws-about-oaths-retaliation-and-enemy-love": {
      "matthew-5-33-37-oaths": "Oaths and Truth-Telling"
    },
    "warnings-about-religious-practices": {
      "matthew-6-1-4-generosity-and-true-reward": "Generosity and the True Reward"
    },
    "wealth-and-worry": {
      "matthew-619-23-true-wealth-and-generosity": "True Wealth and Generosity"
    },
    "wisdom-in-relationships": {
      "matthew-7-1-2-dont-judge": "Don’t Judge",
      "matthew-7-6-pearls-pigs": "Pearls Before Pigs",
      "matthew-7-12-golden-rule": "The Golden Rule"
    },
    "the-choice": {
      "matthew-7-24-27-two-houses": "The Two Houses"
    }
  };

  const streetlights = { name: "STREETLIGHTS", url: "https://www.streetlightsbible.com/" };

  function add(category, rows, provider = "bibleproject", extra = {}) {
    for (const [id, youtube, duration, passages, title, pageSlug, meta] of rows) {
      const video = {
        id,
        youtube,
        duration,
        category,
        passages,
        provider,
        formerStudies: formerStudies[id],
        pageSlug,
        ...extra,
        ...(meta || {}),
        title: title || passages.replaceAll(";", " & ").replaceAll("-", "–"),
      };
      videos.push(video);
    }
  }

  add("Old Testament", [
    ["genesis-1-11", "GQI72THyO5I", "7:43", "Genesis 1-11"],
    ["genesis-12-50", "F4isSyennFo", "8:08", "Genesis 12-50"],
    ["exodus-1-18", "jH_aojNJM3E", "6:33", "Exodus 1-18"],
    ["exodus-19-40", "oNpTha80yyE", "6:27", "Exodus 19-40"],
    ["leviticus", "IJ-FekWUZzE", "8:17", "Leviticus"],
    ["numbers", "tp5MIrMZFqo", "6:51", "Numbers"],
    ["deuteronomy", "q5QEH9bH8AU", "7:49", "Deuteronomy"],
    ["joshua", "JqOqJlFF_eU", "8:48", "Joshua"],
    ["judges", "kOYy8iCfIJ4", "7:30", "Judges"],
    ["ruth", "0h1eoBeR4Jk", "7:12", "Ruth"],
    ["1-samuel", "QJOju5Dw0V0", "7:19", "1 Samuel"],
    ["2-samuel", "YvoWDXNDJgs", "5:57", "2 Samuel"],
    ["kings", "bVFW3wbi9pk", "8:51", "1 Kings;2 Kings"],
    ["chronicles", "HR7xaHv3Ias", "6:29", "1 Chronicles;2 Chronicles"],
    ["ezra-nehemiah", "MkETkRv9tG8", "8:37", "Ezra;Nehemiah"],
    ["esther", "JydNSlufRIs", "9:14", "Esther"],
    ["job", "xQwnH8th_fs", "11:01", "Job"],
    ["psalms", "j9phNEaPrv8", "8:59", "Psalm", "Psalms"],
    ["proverbs", "AzmYV8GNAIM", "8:08", "Proverbs"],
    ["ecclesiastes", "lrsQ1tc-2wk", "8:02", "Ecclesiastes"],
    ["song-songs", "4KC7xE4fgOw", "6:59", "Song of Songs"],
    ["isaiah-1-39", "d0A6Uchb1F8", "8:11", "Isaiah 1-39"],
    ["isaiah-40-66", "_TzdEPuqgQg", "8:06", "Isaiah 40-66"],
    ["jeremiah", "RSK36cHbrk0", "7:15", "Jeremiah"],
    ["lamentations", "p8GDFPdaQZQ", "7:17", "Lamentations"],
    ["ezekiel-1-33", "R-CIPu1nko8", "7:24", "Ezekiel 1-33"],
    ["ezekiel-34-48", "SDeCWW_Bnyw", "7:13", "Ezekiel 34-48"],
    ["daniel", "9cSC9uobtPM", "8:54", "Daniel"],
    ["hosea", "kE6SZ1ogOVU", "7:36", "Hosea"],
    ["joel", "zQLazbgz90c", "6:49", "Joel"],
    ["amos", "mGgWaPGpGz4", "7:13", "Amos"],
    ["obadiah", "i4ogCrEoG5s", "4:59", "Obadiah"],
    ["jonah", "dLIabZc0O4c", "9:01", "Jonah"],
    ["micah", "MFEUEcylwLc", "6:39", "Micah"],
    ["nahum", "Y30DanA5EhU", "5:07", "Nahum"],
    ["habakkuk", "OPMaRqGJPUU", "6:48", "Habakkuk"],
    ["zephaniah", "oFZknKPNvz8", "5:10", "Zephaniah"],
    ["haggai", "juPvv_xcX-U", "5:37", "Haggai"],
    ["zechariah", "_106IfO6Kc0", "8:11", "Zechariah"],
    ["malachi", "HPGShWZ4Jvk", "7:09", "Malachi"],
  ]);
  add("New Testament", [
    ["matthew-1-13", "3Dv4-n6OYGI", "8:17", "Matthew 1-13"],
    ["matthew-14-28", "GGCF3OPWN14", "7:10", "Matthew 14-28"],
    ["mark", "HGHqu9-DtXk", "9:32", "Mark"],
    ["luke-1-9", "XIb_dCIxzr0", "8:16", "Luke 1-9"],
    ["luke-10-24", "26z_KhwNdD8", "7:48", "Luke 10-24"],
    ["john-1-12", "G-2e9mMf7E8", "8:46", "John 1-12"],
    ["john-13-21", "RUfh_wOsauk", "8:32", "John 13-21"],
    ["acts-1-12", "CGbNw855ksw", "8:16", "Acts 1-12"],
    ["acts-13-28", "Z-17KxpjL0Q", "8:04", "Acts 13-28"],
    ["romans-1-4", "ej_6dVdJSIU", "7:47", "Romans 1-4"],
    ["romans-5-16", "0SVTl4Xa5fY", "9:10", "Romans 5-16"],
    ["1-corinthians", "yiHf8klCCc4", "8:47", "1 Corinthians"],
    ["2-corinthians", "3lfPK2vfC54", "8:38", "2 Corinthians"],
    ["galatians", "vmx4UjRFp0M", "9:04", "Galatians"],
    ["ephesians", "Y71r-T98E2Q", "8:57", "Ephesians"],
    ["philippians", "oE9qqW1-BkU", "9:14", "Philippians"],
    ["colossians", "pXTXlDxQsvc", "9:17", "Colossians"],
    ["1-thessalonians", "No7Nq6IX23c", "7:18", "1 Thessalonians"],
    ["2-thessalonians", "kbPBDKOn1cc", "7:11", "2 Thessalonians"],
    ["1-timothy", "7RoqnGcEjcs", "9:16", "1 Timothy"],
    ["2-timothy", "urlvnxCaL00", "7:46", "2 Timothy"],
    ["titus", "PUEYCVXJM3k", "8:21", "Titus"],
    ["philemon", "aW9Q3Jt6Yvk", "6:39", "Philemon"],
    ["hebrews", "1fNWTZZwgbs", "8:17", "Hebrews"],
    ["james", "qn-hLHWwRYY", "8:03", "James"],
    ["1-peter", "WhP7AZQlzCg", "7:57", "1 Peter"],
    ["2-peter", "wWLv_ITyKYc", "8:03", "2 Peter"],
    ["1-3-john", "l3QkE6nKylM", "9:36", "1 John;2 John;3 John"],
    ["jude", "6UoCmakZmys", "7:45", "Jude"],
    ["revelation-1-11", "5nvVVcYD-0w", "11:49", "Revelation 1-11"],
    ["revelation-12-22", "QpnIrbq2bKo", "11:51", "Revelation 12-22"],
  ]);
  add("Bible Overviews", [
    ["old-testament-tanak", "ALsluAKBZ-c", "12:44", "Genesis 1;Malachi 4", "Old Testament / TaNaK Overview"],
    ["new-testament-overview", "Q0BrP8bqj0c", "8:18", "Matthew 1;Revelation 22", "New Testament Overview"],
    ["gospel-mark", "OVRixfameGY", "5:35", "Mark", "The Gospel of Mark"],
  ]);
  add("Torah", [
    ["torah-genesis-1", "KOUV7mWDI34", "6:12", "Genesis 1-11", "Genesis Part 1: Creation and Chaos"],
    ["torah-genesis-2", "VpbWbyx1008", "5:07", "Genesis 12-50", "Genesis Part 2: Chosen and Blessed"],
    ["torah-exodus-1", "0uf-PgW7rqE", "5:44", "Exodus 1-18", "Exodus Part 1: Redemption From Slavery"],
    ["torah-exodus-2", "b0GhR-2kPKI", "5:18", "Exodus 19-40", "Exodus Part 2: Covenant at Mount Sinai"],
    ["torah-leviticus", "WmvyrLXoQio", "7:22", "Leviticus", "Leviticus: Living in God’s Presence"],
    ["torah-numbers", "zebxH-5o-SQ", "6:11", "Numbers", "Numbers: Wandering in the Wilderness"],
    ["torah-deuteronomy", "NMhmDPWeftw", "6:47", "Deuteronomy", "Deuteronomy: Moses’ Final Words"],
  ]);
  add("Wisdom", [
    ["wisdom-proverbs", "Gab04dPs_uA", "5:31", "Proverbs", "The Wisdom of Proverbs"],
    ["wisdom-ecclesiastes", "VeUiuSK81-0", "6:42", "Ecclesiastes", "The Wisdom of Ecclesiastes"],
    ["wisdom-job", "GswSg2ohqmA", "7:15", "Job", "The Wisdom of Job"],
  ]);
  add("Visual Commentaries", [
    ["genesis-1", "afVN-7vY0KA", "7:43", "Genesis 1"],
    ["psalm-1", "E7k01kfBx6Y", "5:39", "Psalm 1"],
    ["psalm-8", "d_-xvaK4wIw", "6:25", "Psalm 8"],
    ["psalm-148", "XgCrFl4Mc5Q", "6:47", "Psalm 148"],
    ["proverbs-8", "k8P-x34iYRE", "7:17", "Proverbs 8"],
    ["isaiah-61", "d_Q6WkD_Pas", "7:18", "Isaiah 61"],
    ["matthew-5-7-sermon-overview", "ajwehw_AT0s", "9:09", "Matthew 5-7", "Sermon on the Mount"],
    ["matthew-5-7-three-part-overview", "ib1DUA-Jj78", "1:39", "Matthew 5-7", "Three-Part Overview", undefined, { channelLink: true }],
    ["matthew-5-3-16-beatitudes", "W9fR7sHw9Y8", "10:23", "Matthew 5", "The Beatitudes"],
    ["matthew-5-9-12-peacemaking", "faWT4b0oc3w", "2:16", "Matthew 5", "The Hard Path of Peacemaking", undefined, { channelLink: true }],
    ["matthew-5-17-20-righteousness-and-jesus-bible", "Bpk-sI4MY58", "6:28", "Matthew 5", "Righteousness and Jesus’ Bible"],
    ["matthew-6-9-13-prayer-jesus", "n_vEB11XKSE", "6:17", "Matthew 6", "The Prayer of Jesus"],
    ["john-1", "XgslCbXOOIE", "6:42", "John 1"],
  ]);
  add("Sermon on the Mount", [
    ["intro-to-sermon-on-the-mount", "NtKb7CJDUZc", "5:25", "Matthew 5-7", "Intro to the Sermon on the Mount"],
    ["the-beatitudes", "s9246LGlngs", "6:46", "Matthew 5", "The Beatitudes"],
    ["jesus-fulfills-the-law", "KUil1m3P2iI", "6:10", "Matthew 5", "Jesus Fulfills the Law"],
    ["wisdom-underneath-laws", "okFibMvn3t0", "8:14", "Matthew 5", "Murder, Adultery, and Divorce"],
    ["wisdom-within-laws-about-oaths-retaliation-and-enemy-love", "3EkD-alQhT8", "8:05", "Matthew 5", "Oaths, Retaliation, and Enemy Love"],
    ["warnings-about-religious-practices", "wCo2LN7E6bo", "6:43", "Matthew 6", "Warnings About Religious Practices"],
    ["lords-prayer", "3-YlqQfKkKk", "9:26", "Matthew 6", "The Lord’s Prayer"],
    ["wealth-and-worry", "GpqOdHV3dmU", "6:55", "Matthew 6", "Wealth and Worry"],
    ["wisdom-in-relationships", "PqEiqCuIsvw", "5:24", "Matthew 7", "Wisdom in Relationships"],
    ["the-choice", "0iJ1-_nH47c", "7:02", "Matthew 7", "The Choice"],
  ]);
  add("The 10 Commandments", [
    ["the-10-commandments-as-wisdom", "4M9BsOvx6cs", "5:06", "Exodus 20;Deuteronomy 5", "The 10 Commandments as Wisdom"],
    ["1st-commandment-no-other-gods", "JGI8nNVkZpA", "5:55", "Exodus 20;Deuteronomy 5", "1st Commandment: No Other Gods"],
    ["2nd-commandment-no-idols", "vXHDUs28rPM", "6:13", "Exodus 20;Deuteronomy 5", "2nd Commandment: No Idols"],
    ["3rd-commandment-do-not-carry-the-name-in-vain", "elhazm4fZeE", "3:54", "Exodus 20;Deuteronomy 5", "3rd Commandment: Do Not Carry the Name in Vain"],
    ["4th-commandment-remember-the-sabbath", "VsAmFJ6quZk", "5:31", "Exodus 20;Deuteronomy 5", "4th Commandment: Remember the Sabbath"],
    ["5th-commandment-honor-your-father-and-mother", "Q7PgVAN2MPo", "5:37", "Exodus 20;Deuteronomy 5", "5th Commandment: Honor Your Father and Mother"],
    ["6th-commandment-do-not-kill", "uAQ5KaEd98Q", "4:03", "Exodus 20;Deuteronomy 5", "6th Commandment: Do Not Kill"],
    ["7th-commandment-do-not-commit-adultery", "Pyk64lwOLpw", "5:07", "Exodus 20;Deuteronomy 5", "7th Commandment: Do Not Commit Adultery"],
    ["8th-commandment-do-not-steal", "WylKQKFI_4M", "4:21", "Exodus 20;Deuteronomy 5", "8th Commandment: Do Not Steal"],
    ["9th-commandment-do-not-bear-false-witness", "SSBRI49NYmY", "5:29", "Exodus 20;Deuteronomy 5", "9th Commandment: Do Not Bear False Witness"],
    ["10th-commandment-do-not-desire-your-neighbors-possessions", "185KpeCc-CY", "3:21", "Exodus 20;Deuteronomy 5", "10th Commandment: Do Not Desire Your Neighbor’s Possessions"],
    ["looking-back-on-the-10-commandments", "O1nDieIu8Xc", "1:43", "Exodus 20;Deuteronomy 5", "Looking Back on the 10 Commandments"],
    ["exploring-wisdom-in-all-10-commandments", "Ya-EbpCXWpw", "54:17", "Exodus 20;Deuteronomy 5", "Exploring Wisdom in All 10 Commandments", undefined, { channelLink: true }],
  ]);
  add("Luke–Acts", [
    ["gospel-luke-1", "_OLezoUvOEQ", "5:06", "Luke 1-2", "The Birth of Jesus"],
    ["gospel-luke-2", "0k4GbvZUPuo", "5:24", "Luke 3-9", "The Baptism of Jesus"],
    ["gospel-luke-3", "jUCCUHurV0I", "4:48", "Luke 9-19", "The Prodigal Son"],
    ["gospel-luke-4", "_unHmAf7INk", "4:25", "Luke 19-23", "The Crucifixion of Jesus"],
    ["gospel-luke-5", "Vb24Lk1Oh5M", "5:16", "Luke 24", "The Resurrection of Jesus"],
    ["gospel-acts-1", "JQhkWmFJKnA", "6:22", "Acts 1-7", "Pentecost"],
    ["gospel-acts-2", "oiVAbkINtRU", "6:00", "Acts 8-12", "The Apostle Paul"],
    ["gospel-acts-3", "fglsbcGSr3A", "4:43", "Acts 13-20", "Paul’s Missionary Journeys"],
    ["gospel-acts-4", "FJsiwOB0Pvg", "4:50", "Acts 21-28", "Bound for Rome"],
  ]);
  add("God and Spiritual Beings", [
    ["god-video", "eAvYmE2YYIU", "8:10", "Genesis 1;Deuteronomy 6;John 1;1 Corinthians 8", "God"],
    ["intro-spiritual-beings", "cBxOZqtGTXE", "5:16", "Genesis 1;Psalm 82;Ephesians 6", "Intro to Spiritual Beings"],
    ["elohim", "U5iyUik97Lg", "3:08", "Genesis 1;Exodus 15;Psalm 82;Psalm 89", "Elohim"],
    ["divine-council", "e1rai6WoOJU", "6:20", "1 Kings 22;Job 1;Psalm 82;Psalm 89;Daniel 7", "The Divine Council"],
    ["angels-cherubim", "-bMRxQbLUlg", "4:38", "Genesis 3;Exodus 25;Isaiah 6;Ezekiel 1;Luke 1-2", "Angels and Cherubim"],
    ["angel-lord", "qgmf8bHayXw", "4:14", "Genesis 16;Genesis 22;Exodus 3;Judges 6;Judges 13", "The Angel of the Lord"],
    ["satan-demons", "CamYtVpoTNk", "6:19", "Genesis 3;Job 1-2;Zechariah 3;Matthew 4;Mark 1;Ephesians 6;Revelation 12", "The Satan and Demons"],
    ["new-humanity", "takEeHtRrMw", "5:08", "Genesis 1;Psalm 8;Romans 8;1 Corinthians 6;Ephesians 2;Revelation 21", "The New Humanity"],
  ]);
  add("Royal Priesthood", [
    ["priests-of-eden", "K60TAYja110", "6:05", "Genesis 1-3;Exodus 19", "Royal Priests of Eden"],
    ["abraham-and-melchizedek", "KlZjA-3hiys", "5:20", "Genesis 14;Psalm 110;Hebrews 7", "Abraham and Melchizedek"],
    ["moses-and-aaron", "rhc1SjvYXqE", "5:02", "Exodus 24;Exodus 28-29;Leviticus 8-9;Numbers 16", "Moses and Aaron"],
    ["david-priestly-king", "JCP2zWaJlGc", "4:40", "1 Samuel 16;2 Samuel 6-7;Psalm 110", "David the Priestly King"],
    ["jesus-the-royal-priest", "LBr-blQxIm4", "5:44", "Matthew 26-27;Luke 24;John 19-20;Hebrews 4-10", "Jesus the Royal Priest"],
    ["royal-priesthood", "Tw-bBfBDpE0", "5:05", "Exodus 19;1 Peter 2;Revelation 1;Revelation 5", "The Royal Priesthood"],
  ]);
  add("Character of God", [
    ["character-of-god-exodus", "nxwzq1PJImM", "6:06", "Exodus 34;Numbers 14;Psalm 86;Psalm 103;Joel 2;Jonah 4", "Exodus 34:6–7"],
    ["character-of-god-compassion", "qJEtyAiAQik", "5:06", "Exodus 34;Isaiah 49;Psalm 103;Luke 15", "Rakhamim / Compassion"],
    ["character-of-god-grace", "ABPVVw_aw44", "4:39", "Exodus 34;Psalm 145;Romans 3;Ephesians 2", "Khen / Grace"],
    ["slow-to-anger", "TeQ1nq_YJD0", "5:21", "Exodus 34;Proverbs 14;Joel 2;Jonah 4;Nahum 1", "’Erek ’Appayim / Slow to Anger"],
    ["loyal-love", "UfbyFLgs_NM", "5:11", "Exodus 34;Ruth 1-4;Psalm 136;Hosea 2;John 1", "Khesed / Loyal Love"],
    ["faithful", "HCLuq_5o7_o", "5:12", "Exodus 34;Deuteronomy 7;Psalm 89;Lamentations 3;2 Timothy 2", "Emet / Faithfulness"],
  ]);
  add("Themes", [
    ["holy-spirit", "1_JMZNIWybs", "7:33", "Genesis 1;Numbers 11;Ezekiel 36-37;Joel 2;Luke 3;John 14-16;Acts 2;Acts 10;Romans 8;Galatians 5;1 Corinthians 12", "Spirit of God"],
    ["holy-spirit-classic", "oNNZO9i1Gjc", "4:11", "Genesis 1;Numbers 11;Ezekiel 36-37;Joel 2;Acts 2", "Holy Spirit (2017)", "holy-spirit"],
    ["the-wilderness", "b54d_GhBthI", "6:02", "Exodus 16-17;Numbers 14;Deuteronomy 8;1 Kings 19;Isaiah 40;Matthew 4;Luke 4", "The Wilderness"],
    ["redemption", "uib2G8GkG60", "6:09", "Exodus 6;Leviticus 25;Ruth 3-4;Isaiah 43;Romans 3;Galatians 4;Ephesians 1", "Redemption"],
    ["the-exodus-way", "dYPlBq8ELvA", "5:35", "Exodus 12-15;Isaiah 43;Luke 9;1 Corinthians 10", "The Exodus Way"],
    ["the-mountain", "CxDIeoVz7_8", "3:21", "Genesis 22;Exodus 19;1 Kings 18-19;Isaiah 2;Matthew 17;Hebrews 12", "The Mountain"],
    ["chaos-dragon", "Nt08B4rm0qo", "6:36", "Job 41;Psalm 74;Isaiah 27;Revelation 12-13", "Chaos Dragon"],
    ["the-city", "5yZLFmVHfaw", "7:02", "Genesis 4;Genesis 11;Psalm 48;Jeremiah 29;Revelation 18;Revelation 21", "The City"],
    ["anointing", "-uPNMO-YA5E", "3:21", "Exodus 30;1 Samuel 10;1 Samuel 16;Psalm 23;Isaiah 61;Luke 4", "Anointing"],
    ["last-will-be-first", "n-UenIDevpI", "5:31", "Matthew 19-20;Mark 9-10;Luke 13-14;Philippians 2", "The Last Will Be First"],
    ["blessing-and-curse", "jQaeIJOA6J0", "6:04", "Genesis 3;Genesis 12;Deuteronomy 28-30;Psalm 1;Galatians 3", "Blessing and Curse"],
    ["eternal-life", "uCOycIMyJZM", "5:31", "John 3;John 6;John 10-11;John 17;Romans 6;1 John 5", "Eternal Life"],
    ["the-test", "sR4AT0LMJ5c", "6:17", "Genesis 3;Genesis 22;Exodus 16;Job 1-2;Matthew 4;James 1", "The Test"],
    ["water-of-life", "PgmAkM39Zt4", "4:56", "Genesis 2;Exodus 17;Psalm 42;Ezekiel 47;John 4;John 7;Revelation 22", "Water of Life"],
    ["tree-of-life", "TJLan-pJzfQ", "4:52", "Genesis 2-3;Proverbs 3;Proverbs 11;Revelation 2;Revelation 22", "Tree of Life"],
    ["sabbath-video", "PFTLvkB3JLM", "5:27", "Genesis 2;Exodus 16;Exodus 20;Leviticus 23;Deuteronomy 5;Mark 2-3;Hebrews 4", "Sabbath"],
    ["generosity", "62CliEkRCso", "5:12", "Deuteronomy 15;Proverbs 11;Matthew 6;Luke 12;Acts 4;2 Corinthians 8-9", "Generosity"],
    ["temple", "wTnq6I3vUbU", "4:41", "Exodus 25;Exodus 40;1 Kings 6-8;Ezra 3;John 2;1 Corinthians 3;1 Corinthians 6;Ephesians 2;Revelation 21", "Temple"],
    ["son-of-man", "z6cWEcqxhlI", "5:51", "Daniel 7;Matthew 24-26;Mark 14;Luke 21;Revelation 1", "Son of Man"],
    ["the-way-of-the-exile", "XzWpa0gcPyo", "5:20", "Jeremiah 29;Daniel 1;Daniel 3;Daniel 6;1 Peter 1-2", "The Way of the Exile"],
    ["exile", "xSua9_WhQFE", "5:11", "Genesis 3;2 Kings 24-25;2 Chronicles 36;Ezra 1;Psalm 137;Lamentations 1;Ezekiel 1", "Exile"],
    ["justice", "A14THPoc4-4", "6:18", "Deuteronomy 16;Psalm 82;Proverbs 31;Isaiah 1;Amos 5;Micah 6;James 2", "Justice"],
    ["public-reading-scripture", "BO1Y9XyWKTw", "3:30", "Deuteronomy 31;Joshua 8;Nehemiah 8;Luke 4;1 Timothy 4", "Public Reading of Scripture"],
    ["day-of-the-lord", "tEBc2gSSW04", "6:02", "Isaiah 13;Joel 2;Amos 5;Zephaniah 1;1 Thessalonians 5;2 Peter 3", "Day of the Lord"],
    ["image-of-god", "YbipxLDtY8c", "6:17", "Genesis 1;Genesis 5;Genesis 9;Psalm 8;Colossians 1;James 3", "Image of God"],
    ["gospel-kingdom", "xmFPS0f-kzs", "5:48", "Isaiah 52;Matthew 4-5;Matthew 13;Mark 1;Luke 4;Acts 28", "Gospel of the Kingdom"],
    ["law", "3BGO9Mmd_cU", "6:00", "Exodus 20-23;Deuteronomy 5-6;Psalm 119;Matthew 5;Romans 7;Galatians 3", "The Law"],
    ["sacrifice-and-atonement", "G_OlRWGLdnw", "6:51", "Genesis 22;Exodus 12;Leviticus 1-7;Leviticus 16;Isaiah 53;John 1;Romans 3;Hebrews 9-10", "Sacrifice and Atonement"],
    ["holiness", "l9vn5UvsHvM", "6:35", "Exodus 3;Leviticus 10;Leviticus 19;Isaiah 6;Ezekiel 47;1 Peter 1", "Holiness"],
    ["covenants", "6v4jKkFj3TI", "5:36", "Genesis 9;Genesis 12;Genesis 15;Genesis 17;Exodus 19;Exodus 24;2 Samuel 7;Jeremiah 31;Luke 22;Hebrews 8", "Covenants"],
    ["messiah", "3dEh25pduQ8", "5:48", "Genesis 3;2 Samuel 7;Psalm 2;Isaiah 9;Isaiah 11;Micah 5;Matthew 1-2;Mark 8;John 20", "The Messiah"],
    ["heaven-and-earth", "Zy2AQlK6C5k", "6:43", "Genesis 1-2;Isaiah 65-66;Matthew 6;Colossians 1;Revelation 21-22", "Heaven & Earth"],
  ]);
  add("Word Studies", [
    ["shema-listen", "6KQLOuIKaRA", "3:26", "Deuteronomy 6;Proverbs 1;Matthew 13", "Shema / Listen"],
    ["yhwh-lord", "eLrGM26pmM0", "4:00", "Exodus 3;Exodus 6;Deuteronomy 6", "YHWH / LORD"],
    ["ahavah-love", "HV_LUs2lnIQ", "4:07", "Deuteronomy 6;Leviticus 19;John 13;1 Corinthians 13", "Ahavah / Love"],
    ["lev-heart", "aS4iM6KpPYo", "3:50", "Deuteronomy 6;Proverbs 4;Jeremiah 31;Ezekiel 36", "Lev / Heart"],
    ["nephesh-soul", "g_igCcWAMAM", "4:23", "Genesis 2;Deuteronomy 6;Psalm 42;Psalm 103", "Nephesh / Soul"],
    ["meod-strength", "9aaVy1AmFX4", "4:43", "Deuteronomy 6;2 Kings 23;Mark 12", "Meod / Strength"],
    ["yakhal-hope", "4WYNBjJSYvE", "4:34", "Psalm 33;Psalm 130;Isaiah 40;Romans 8;Hebrews 11", "Yakhal / Hope"],
    ["shalom-peace", "oLYORLZOaZE", "3:49", "Isaiah 9;Isaiah 32;Luke 2;John 14;Ephesians 2", "Shalom / Peace"],
    ["chara-joy", "qvOhQTuD2e0", "4:32", "Psalm 16;Nehemiah 8;Isaiah 55;Luke 2;Philippians 4", "Chara / Joy"],
    ["agape-love", "slyevQ1LW7A", "4:49", "John 3;John 13;1 Corinthians 13;1 John 4", "Agape / Love"],
    ["khata-sin", "aNOZ7ocLD74", "5:43", "Genesis 4;Judges 20;Proverbs 19;Romans 3", "Khata / Sin"],
    ["pesha-transgression", "cq-r9FFN5ew", "5:46", "Exodus 22;Psalm 51;Isaiah 53;1 Peter 2", "Pesha / Transgression"],
    ["avon-iniquity", "w1zkwkI9oAw", "5:00", "Genesis 4;Exodus 34;Psalm 32;Isaiah 53", "Avon / Iniquity"],
    ["euangelion-gospel", "HT41M013X3A", "4:31", "Isaiah 40;Isaiah 52;Mark 1;Luke 4;Romans 1", "Euangelion / Gospel"],
    ["martus-witness", "jhcmzjwbvyk", "4:28", "Isaiah 43;Luke 24;Acts 1;Revelation 1", "Martus / Witness"],
    ["what-is-passover", "14x_PtlnJHw", "2:46", "Exodus 12;Deuteronomy 16;Luke 22;1 Corinthians 5", "What Is Passover?"],
    ["hebrew-work-serve", "hhkafDU0XF0", "0:54", "Genesis 2;Exodus 1;Exodus 3", "Work and Serve: Why This Hebrew Word Can Mean Something Good or Terrible", undefined, { channelLink: true }],
    ["hebrew-sign", "YMTR7M33eIQ", "0:48", "Genesis 9;Exodus 4;Exodus 12", "This Hebrew Word Is Translated as “Sign”", undefined, { channelLink: true }],
    ["hebrew-remember", "YoOgGeDfXDk", "1:00", "Genesis 8;Exodus 2;Exodus 20", "Why “Remember” Means So Much in the Bible", undefined, { channelLink: true }],
    ["hebrew-outcry", "aLvcF1NLwYU", "1:00", "Genesis 18;Exodus 2-3", "These Two Hebrew Words Both Mean “Outcry”", undefined, { channelLink: true }],
  ]);
  add("How to Read the Bible", [
    ["how-to-read-the-bible-overview", "plSNIwhAn5o", "1:11", "2 Timothy 3;Psalm 1", "How to Read the Bible Overview", undefined, { playlist: "PLH0Szn1yYNedn4FbBMMtOlGN-BPLQ54IH" }],
    ["what-is-bible", "ak06MSETeo4", "5:48", "2 Timothy 3", "What Is the Bible?"],
    ["the-story-of-the-bible", "7_CGP-12AE0", "5:38", "Genesis 1;Luke 24;Revelation 22", "The Story of the Bible"],
    ["literary-styles-bible", "oUXJ8Owes8E", "5:28", "Luke 1", "Literary Styles"],
    ["bible-jewish-meditation-literature-h2r", "VhmlJBUIoLk", "4:31", "Psalm 1;Psalm 119", "Ancient Jewish Meditation Literature"],
    ["plot-biblical-narrative", "dLFCE8z__hw", "5:13", "Ruth 1", "Plot"],
    ["character-biblical-narrative", "0EQDGax19xk", "5:28", "Genesis 37", "Character"],
    ["setting-biblical-narrative", "7FuT8WtoAK0", "5:46", "Exodus 1", "Setting"],
    ["design-patterns-biblical-narrative", "rkqsQpck8YU", "6:07", "Genesis 6", "Design Patterns"],
    ["movements", "xTk9w9J9yKo", "3:25", "Genesis 1;Ruth 1;Luke 1", "Movements"],
    ["links", "pmoZlNOkV1I", "3:06", "Genesis 1;Psalm 1;Matthew 1;Luke 24", "Links"],
    ["art-biblical-poetry", "q9yp1ZXbsEg", "5:23", "Psalm 19;Psalm 100;Lamentations 3", "Poetry"],
    ["metaphor-biblical-poetry", "L9W5afjndtU", "5:12", "Psalm 23;Psalm 42;Song of Songs 2", "Poetic Metaphor"],
    ["book-of-psalms", "dpny22k_7uk", "5:30", "Psalm 1;Psalm 150", "The Book of Psalms"],
    ["the-prophets", "edcqUu_BtN0", "5:18", "Isaiah 1;Jeremiah 1;Ezekiel 1;Hosea 1", "The Prophets"],
    ["reading-biblical-law", "Sew1kBIe-W0", "6:19", "Exodus 20;Leviticus 1;Deuteronomy 5", "Biblical Law"],
    ["books-solomon", "WJgt1vRkPbI", "5:28", "Proverbs 1;Ecclesiastes 1;Song of Songs 1", "The Books of Solomon"],
    ["how-to-read-gospel", "xrzq_X1NNaA", "5:47", "Matthew 1;Mark 1;Luke 1;John 1", "The Gospel"],
    ["how-to-read-the-bible-the-parables-of-jesus", "XX-aAg4_U2Q", "5:42", "Matthew 13;Matthew 25;Mark 4;Luke 10;Luke 15", "The Parables of Jesus"],
    ["new-testament-letters-epistles-historical-context", "GZuceW7eh5M", "5:21", "Romans 1;1 Corinthians 1;Philemon 1", "New Testament Letters: Historical Context"],
    ["new-testament-letters-literary-context", "ZPZ2uABVMKA", "5:30", "Ephesians 1;Philippians 1;James 1", "New Testament Letters: Literary Context"],
    ["apocalyptic-literature", "UNDX4tUdj1Y", "6:58", "Daniel 7;Zechariah 1;Revelation 1", "Apocalyptic Literature"],
    ["history-of-bible-translation", "tU_BuZhWBl0", "1:01", "Nehemiah 8;Acts 2", "History of Bible Translation", undefined, { channelLink: true }],
    ["meditation-psalms-1-2", "AutIC8HIdI0", "1:08", "Psalm 1-2", "Reading the Bible as Meditation Literature: Psalms 1 and 2", undefined, { channelLink: true }],
  ]);
  add("Streetlights Remix", [
    ["old-testament-overview-explainer-streetlights-remix", "sK65rTxuNBk", "13:16", "Genesis 1;Exodus 19;Deuteronomy 34;Joshua 1;2 Samuel 7;2 Kings 25;Isaiah 1;Malachi 4", "Old Testament (Streetlights Remix)"],
    ["genesis-overview-explainer-streetlights-remix", "atYepYAjznE", "15:49", "Genesis", "Genesis (Streetlights Remix)"],
    ["exodus-overview-explainer-streetlights-remix", "32lo1ma_Beg", "12:56", "Exodus", "Exodus (Streetlights Remix)"],
    ["leviticus-overview-explainer-streetlights-remix", "jmRVW6kalRU", "8:44", "Leviticus", "Leviticus (Streetlights Remix)"],
    ["numbers-overview-explainer-streetlights-remix", "aTpfjFOC85c", "7:23", "Numbers", "Numbers (Streetlights Remix)"],
    ["deuteronomy-overview-explainer-streetlights-remix", "cNTahfkg6JU", "8:18", "Deuteronomy", "Deuteronomy (Streetlights Remix)"],
    ["joshua-overview-explainer-streetlights-remix", "ncd8UkQjYgg", "9:16", "Joshua", "Joshua (Streetlights Remix)"],
    ["judges-overview-explainer-streetlights-remix", "vLKJjW7TvZQ", "8:08", "Judges", "Judges (Streetlights Remix)"],
    ["ruth-overview-explainer-streetlights-remix", "FBLratlIRxQ", "7:33", "Ruth", "Ruth (Streetlights Remix)"],
    ["1-samuel-overview-explainer-streetlights-remix", "0q-TSDarEm4", "7:48", "1 Samuel", "1 Samuel (Streetlights Remix)"],
    ["2-samuel-overview-explainer-streetlights-remix", "1zURarpLOJY", "6:28", "2 Samuel", "2 Samuel (Streetlights Remix)"],
    ["1-2-kings-overview-explainer-streetlights-remix", "w10qjwNOUes", "9:32", "1 Kings;2 Kings", "1 & 2 Kings (Streetlights Remix)"],
    ["isaiah-overview-explainer-streetlights-remix", "0jjXFXjgcBs", "15:53", "Isaiah", "Isaiah (Streetlights Remix)"],
    ["jeremiah-overview-explainer-streetlights-remix", "MARa6qb8Lpw", "7:24", "Jeremiah", "Jeremiah (Streetlights Remix)"],
    ["ezekiel-overview-explainer-streetlights-remix", "7aoI_RZszs8", "13:37", "Ezekiel", "Ezekiel (Streetlights Remix)"],
    ["hosea-overview-explainer-streetlights-remix", "nkhcWmvMKy8", "7:49", "Hosea", "Hosea (Streetlights Remix)"],
    ["joel-overview-explainer-streetlights-remix", "LhfedzId_0s", "6:58", "Joel", "Joel (Streetlights Remix)"],
    ["amos-overview-explainer-streetlights-remix", "pzzlryWATy0", "7:25", "Amos", "Amos (Streetlights Remix)"],
    ["obadiah-overview-explainer-streetlights-remix", "VMs_eNjFY80", "5:10", "Obadiah", "Obadiah (Streetlights Remix)"],
    ["jonah-overview-explainer-streetlights-remix", "SesvNXKiYTA", "9:06", "Jonah", "Jonah (Streetlights Remix)"],
    ["micah-overview-explainer-streetlights-remix", "BhPvDqWl3Bs", "6:50", "Micah", "Micah (Streetlights Remix)"],
    ["nahum-overview-explainer-streetlights-remix", "ixlULk4zhPI", "5:16", "Nahum", "Nahum (Streetlights Remix)"],
    ["habakkuk-overview-explainer-streetlights-remix", "NfL01rzk3x4", "6:56", "Habakkuk", "Habakkuk (Streetlights Remix)"],
    ["zephaniah-overview-explainer-streetlights-remix", "hIXWmu6W6wQ", "5:21", "Zephaniah", "Zephaniah (Streetlights Remix)"],
    ["haggai-overview-explainer-streetlights-remix", "YK74QWK4znU", "5:49", "Haggai", "Haggai (Streetlights Remix)"],
    ["zechariah-overview-explainer-streetlights-remix", "5UkAKeshVZw", "8:22", "Zechariah", "Zechariah (Streetlights Remix)"],
    ["matthew-overview-explainer-streetlights-remix", "JFfYXXSeA9w", "15:27", "Matthew", "Matthew (Streetlights Remix)"],
    ["mark-overview-explainer-streetlights-remix", "3OGzOmsnlnY", "10:22", "Mark", "Mark (Streetlights Remix)"],
    ["luke-overview-explainer-streetlights-remix", "qP6VcRzGVxI", "16:29", "Luke", "Luke (Streetlights Remix)"],
    ["john-overview-explainer-streetlights-remix", "N1bTsZpXqNM", "17:14", "John", "John (Streetlights Remix)"],
    ["acts-overview-explainer-streetlights-remix", "s_W4pObqvus", "15:45", "Acts", "Acts (Streetlights Remix)"],
    ["romans-overview-explainer-streetlights-remix", "T8Lf1THjpoU", "16:39", "Romans", "Romans (Streetlights Remix)"],
    ["1-corinthians-overview-explainer-streetlights-remix", "7-XilyXDqYI", "9:12", "1 Corinthians", "1 Corinthians (Streetlights Remix)"],
    ["2-corinthians-overview-explainer-streetlights-remix", "jLNHV65wN5s", "9:25", "2 Corinthians", "2 Corinthians (Streetlights Remix)"],
    ["galatians-overview-explainer-streetlights-remix", "WtHMG5ALvrI", "9:34", "Galatians", "Galatians (Streetlights Remix)"],
    ["ephesians-overview-explainer-streetlights-remix", "peTuqOzX3Kk", "9:39", "Ephesians", "Ephesians (Streetlights Remix)"],
    ["philippians-overview-explainer-streetlights-remix", "OtHJ9sQqxsI", "9:45", "Philippians", "Philippians (Streetlights Remix)"],
    ["colossians-overview-explainer-streetlights-remix", "TOqFrDwFPcY", "9:45", "Colossians", "Colossians (Streetlights Remix)"],
    ["1-thessalonians-overview-explainer-streetlights-remix", "knd0p6lHx1U", "7:52", "1 Thessalonians", "1 Thessalonians (Streetlights Remix)"],
    ["2-thessalonians-overview-explainer-streetlights-remix", "VlE6toEugNo", "7:39", "2 Thessalonians", "2 Thessalonians (Streetlights Remix)"],
    ["1-timothy-overview-explainer-streetlights-remix", "9ecLk5ndCFo", "9:47", "1 Timothy", "1 Timothy (Streetlights Remix)"],
    ["2-timothy-overview-explainer-streetlights-remix", "TRQLVwSqSCo", "8:10", "2 Timothy", "2 Timothy (Streetlights Remix)"],
    ["titus-overview-explainer-streetlights-remix", "sebzaVqFzRA", "8:53", "Titus", "Titus (Streetlights Remix)"],
    ["philemon-overview-explainer-streetlights-remix", "Cgx6smp2qkQ", "7:07", "Philemon", "Philemon (Streetlights Remix)"],
    ["hebrews-overview-explainer-streetlights-remix", "mZ2xyA9CQ4w", "8:54", "Hebrews", "Hebrews (Streetlights Remix)"],
    ["james-overview-explainer-streetlights-remix", "f8876qOdcw0", "8:50", "James", "James (Streetlights Remix)"],
    ["1-peter-overview-explainer-streetlights-remix", "fuAc_eKFdIg", "8:29", "1 Peter", "1 Peter (Streetlights Remix)"],
    ["2-peter-overview-explainer-streetlights-remix", "VKZPhOcVQhw", "8:38", "2 Peter", "2 Peter (Streetlights Remix)"],
    ["1-3-john-overview-explainer-streetlights-remix", "RlQZAEw0m3k", "10:10", "1 John;2 John;3 John", "1, 2 & 3 John (Streetlights Remix)"],
    ["jude-overview-explainer-streetlights-remix", "atIzTh_ysKY", "8:20", "Jude", "Jude (Streetlights Remix)"],
    ["revelation-overview-explainer-streetlights-remix", "7zXd5Ybi0p8", "24:06", "Revelation", "Revelation (Streetlights Remix)"],
    ["city-theme-video-streetlights-remix", "i7kIlPxYI8c", "6:57", "Genesis 4;Genesis 11;Psalm 48;Jeremiah 29;Revelation 18;Revelation 21", "The City (Streetlights Remix)"],
    ["public-reading-scripture-theme-video-streetlights-remix", "SO_JFCKhD7Y", "3:22", "Deuteronomy 31;Joshua 8;Nehemiah 8;Luke 4;1 Timothy 4", "Public Reading of Scripture (Streetlights Remix)"],
    ["god-theme-video-streetlights-remix", "JIlbN34x4QE", "8:08", "Genesis 1;Deuteronomy 6;John 1;1 Corinthians 8", "God (Streetlights Remix)"],
    ["law-theme-video-streetlights-remix", "tnmWrY9YYjM", "5:56", "Exodus 20-23;Deuteronomy 5-6;Psalm 119;Matthew 5;Romans 7;Galatians 3", "The Law (Streetlights Remix)"],
    ["messiah-theme-video-streetlights-remix", "6AwiBbRfI8k", "5:40", "Genesis 3;2 Samuel 7;Psalm 2;Isaiah 9;Isaiah 11;Micah 5;Matthew 1-2;Mark 8;John 20", "The Messiah (Streetlights Remix)"],
    ["temple-theme-video-streetlights-remix", "N9vgEE5dtb0", "4:37", "Exodus 25;Exodus 40;1 Kings 6-8;Ezra 3;John 2;1 Corinthians 3;1 Corinthians 6;Ephesians 2;Revelation 21", "Temple (Streetlights Remix)"],
    ["justice-theme-video-streetlights-remix", "8x4mRVe6TTQ", "6:05", "Deuteronomy 16;Psalm 82;Proverbs 31;Isaiah 1;Amos 5;Micah 6;James 2", "Justice (Streetlights Remix)"],
    ["holy-spirit-theme-video-streetlights-remix", "dmKo8HVPDpk", "4:09", "Genesis 1;Numbers 11;Ezekiel 36-37;Joel 2;Luke 3;John 14-16;Acts 2;Acts 10;Romans 8;Galatians 5;1 Corinthians 12", "Holy Spirit (Streetlights Remix)"],
    ["eternal-life-theme-video-streetlights-remix", "Av_UW8uL-2A", "5:29", "John 3;John 6;John 10-11;John 17;Romans 6;1 John 5", "Eternal Life (Streetlights Remix)"],
    ["gospel-kingdom-theme-video-streetlights-remix", "7zIFBKccjHA", "5:10", "Isaiah 52;Matthew 4-5;Matthew 13;Mark 1;Luke 4;Acts 28", "Gospel of the Kingdom (Streetlights Remix)"],
    ["last-will-be-first-theme-video-streetlights-remix", "pHR-F5TIUNs", "5:15", "Matthew 19-20;Mark 9-10;Luke 13-14;Philippians 2", "The Last Will Be First (Streetlights Remix)"],
  ], "bibleproject", { coCreator: streetlights });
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
