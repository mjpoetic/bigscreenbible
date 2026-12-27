// Original Big Screen Bible schedules. Store chapter keys, never a particular translation's text.
// Keep published ids and chapter assignments stable. A different edition needs its own id.
(() => {
  "use strict";

  function buildCatalog() {
    const chapters = bookDefinitions.flatMap(([book, count]) =>
      Array.from({ length: count }, (_, index) => book + " " + (index + 1)));
    const nt = chapters.slice(chapters.indexOf("Matthew 1"));
    const gospels = nt.slice(0, nt.indexOf("Acts 1"));

    function consecutive(keys, length = keys.length) {
      const boundary = i => Math.round(i * keys.length / length);
      return Array.from({ length }, (_, i) => ({
        chapters: keys.slice(boundary(i), boundary(i + 1)),
      }));
    }

    // An original whole-chapter reading order. Wisdom books and undated psalms
    // are companions to a period, not claims about their dates of composition.
    function chronological() {
      const order = [];
      const lengths = new Map(bookDefinitions);
      function add(book, first = 1, last = lengths.get(book)) {
        for (let n = first; n <= last; n++) order.push(book + " " + n);
      }
      function books(...names) { names.forEach(name => add(name)); }
      function psalms(...numbers) { numbers.forEach(n => add("Psalm", n, n)); }
      add("Genesis", 1, 11);
      add("Job");
      add("Genesis", 12);
      books("Exodus", "Leviticus", "Numbers", "Deuteronomy");
      psalms(90);
      books("Joshua", "Judges", "Ruth");
      add("1 Chronicles", 1, 9);
      add("1 Samuel", 1, 20);
      psalms(11, 59);
      add("1 Samuel", 21, 22);
      psalms(34, 52, 56, 142);
      add("1 Samuel", 23, 26);
      psalms(54, 57);
      add("1 Samuel", 27);
      add("1 Chronicles", 10, 10);
      add("2 Samuel", 1, 5);
      add("1 Chronicles", 11, 14);
      add("2 Samuel", 6, 7);
      add("1 Chronicles", 15, 17);
      psalms(15, 24, 96, 105, 106);
      add("2 Samuel", 8, 10);
      add("1 Chronicles", 18, 20);
      psalms(60);
      add("2 Samuel", 11, 12);
      psalms(51, 32);
      add("2 Samuel", 13, 18);
      psalms(3, 63);
      add("2 Samuel", 19);
      psalms(18);
      add("1 Chronicles", 21);
      add("1 Kings", 1, 2);
      function songs(first, last) {
        for (let i = first; i <= last; i++) if (!order.includes("Psalm " + i)) psalms(i);
      }
      songs(1, 72);
      add("1 Kings", 3, 4);
      add("2 Chronicles", 1, 1);
      books("Proverbs", "Song of Songs");
      add("1 Kings", 5, 11);
      add("2 Chronicles", 2, 9);
      add("Ecclesiastes");
      add("1 Kings", 12, 16);
      add("2 Chronicles", 10, 16);
      add("1 Kings", 17);
      add("2 Chronicles", 17, 20);
      add("2 Kings", 1, 9);
      add("2 Chronicles", 21, 22);
      add("2 Kings", 10, 14);
      add("2 Chronicles", 23, 25);
      books("Jonah", "Amos", "Hosea");
      add("2 Kings", 15, 17);
      add("2 Chronicles", 26, 28);
      add("Isaiah", 1, 35);
      add("Micah");
      add("2 Kings", 18, 20);
      add("2 Chronicles", 29, 32);
      add("Isaiah", 36, 39);
      songs(73, 89);
      add("2 Kings", 21, 23);
      add("2 Chronicles", 33, 35);
      books("Nahum", "Zephaniah", "Habakkuk");
      add("Jeremiah", 1, 35);
      add("2 Kings", 24, 24);
      add("Daniel", 1, 4);
      add("Ezekiel", 1, 24);
      add("Jeremiah", 36, 39);
      add("2 Kings", 25);
      add("2 Chronicles", 36);
      books("Lamentations", "Obadiah");
      psalms(137);
      add("Jeremiah", 40);
      add("Ezekiel", 25);
      add("Daniel", 5);
      add("Isaiah", 40);
      songs(90, 119);
      add("Ezra", 1, 6);
      books("Haggai", "Zechariah", "Esther");
      add("Ezra", 7);
      add("Nehemiah");
      songs(120, 150);
      books("Joel", "Malachi");

      // Parallel Gospel accounts grouped by episode, then the church in Acts.
      add("John", 1, 1); add("Luke", 1, 2); add("Matthew", 1, 2);
      add("Matthew", 3, 4); add("Luke", 3, 4); add("Mark", 1, 1);
      add("John", 2, 5); add("Luke", 5, 6); add("Mark", 2, 3);
      add("Matthew", 5, 10); add("Luke", 7, 8); add("Matthew", 11, 13);
      add("Mark", 4, 6); add("Matthew", 14, 15); add("John", 6, 6);
      add("Mark", 7, 9); add("Matthew", 16, 18); add("Luke", 9, 10);
      add("John", 7, 10); add("Luke", 11, 17); add("John", 11, 11);
      add("Matthew", 19, 20); add("Mark", 10, 10); add("Luke", 18, 19);
      add("John", 12, 12); add("Matthew", 21, 25); add("Mark", 11, 13);
      add("Luke", 20, 22); add("Matthew", 26, 26); add("Mark", 14, 14);
      add("John", 13, 17); add("Matthew", 27, 27); add("Mark", 15, 15);
      add("Luke", 23, 23); add("John", 18, 19);
      add("Matthew", 28); add("Mark", 16); add("Luke", 24); add("John", 20);
      add("Acts", 1, 12); add("James");
      add("Acts", 13, 15); add("Galatians");
      add("Acts", 16, 18); books("1 Thessalonians", "2 Thessalonians");
      add("Acts", 19, 19); add("1 Corinthians");
      add("Acts", 20, 20); books("2 Corinthians", "Romans");
      add("Acts", 21);
      books("Ephesians", "Philippians", "Colossians", "Philemon", "1 Timothy",
        "Titus", "1 Peter", "2 Timothy", "Hebrews", "2 Peter", "Jude", "1 John", "2 John", "3 John", "Revelation");
      return consecutive(order, 365);
    }

    function readings(...entries) {
      return entries.map(([title, ...chapters]) => ({ title, chapters }));
    }

    return [
      {
        id: "meet-jesus", title: "Getting to Know Jesus", art: "galilee",
        description: "Meet Jesus at a fishing boat, a dinner table and an empty tomb. Read one Gospel chapter each day for a week.",
        days: readings(
          ["The call by the lake", "Luke 5"],
          ["A conversation at the well", "John 4"],
          ["Who is my neighbor?", "Luke 10"],
          ["Bread for a crowd", "Mark 6"],
          ["A towel and a basin", "John 13"],
          ["At the cross", "John 19"],
          ["Mary hears her name", "John 20"],
        ),
      },
      {
        id: "peace", title: "Peace in Times of Worry", art: 1,
        description: "Begin with a shepherd’s care in Psalm 23. Hear what Jesus says about tomorrow and what Paul writes from prison about prayer.",
        days: readings(
          ["Beside still waters", "Psalm 23"],
          ["Birds and wildflowers", "Matthew 6"],
          ["When I am afraid", "Psalm 56"],
          ["Peace in the upper room", "John 14"],
          ["An invitation to rest", "Matthew 11"],
          ["A quiet soul", "Psalm 131"],
          ["Bringing our requests to God", "Philippians 4"],
        ),
      },
      {
        id: "parables", title: "Stories Jesus Told", art: 0,
        description: "A farmer scatters seed. A father runs to meet his son. Spend a week with the people and places in Jesus’ parables.",
        days: readings(
          ["A sower goes out", "Mark 4"],
          ["Weeds among the wheat", "Matthew 13"],
          ["A banquet with empty seats", "Luke 14"],
          ["Two sons and their father", "Luke 15"],
          ["Workers in a vineyard", "Matthew 20"],
          ["Two men at prayer", "Luke 18"],
          ["Lamps for a wedding", "Matthew 25"],
        ),
      },
      {
        id: "storms", title: "When Storms Come", art: 4,
        description: "Read the words of people who are grieving, exhausted or afraid. Follow Elijah into the wilderness and Paul onto a ship in a storm.",
        days: readings(
          ["How long?", "Psalm 13"],
          ["Bread for Elijah", "1 Kings 19"],
          ["A refuge when the earth shakes", "Psalm 46"],
          ["Jesus weeps with a family", "John 11"],
          ["A boat in the wind", "Matthew 14"],
          ["Fourteen nights at sea", "Acts 27"],
          ["Nothing can separate us", "Romans 8"],
        ),
      },
      {
        id: "prayer", title: "Learning to Pray", art: 5,
        description: "Listen to Hannah pray in silence, David ask for mercy and the early church pray together. Notice what each brings before God.",
        days: readings(
          ["Hannah’s unspoken words", "1 Samuel 1"],
          ["Solomon asks for wisdom", "1 Kings 3"],
          ["A clean heart", "Psalm 51"],
          ["Teach us to pray", "Luke 11"],
          ["Jesus prays for his friends", "John 17"],
          ["A church asks for courage", "Acts 4"],
          ["A prayer for others", "Ephesians 3"],
        ),
      },
      {
        id: "fruit", title: "Fruit of the Spirit", art: 2,
        description: "Read Paul’s list in Galatians, then spend a day with each of the nine qualities he names. Look for them in letters, songs and stories.",
        days: readings(
          ["Walking by the Spirit", "Galatians 5"],
          ["Love that endures", "1 Corinthians 13"],
          ["Joy in the Lord", "Philippians 4"],
          ["Peace in one body", "Colossians 3"],
          ["The patience of a farmer", "James 5"],
          ["Kindness at the king’s table", "2 Samuel 9"],
          ["Goodness in the light", "Ephesians 5"],
          ["Faithfulness in exile", "Daniel 6"],
          ["Gentleness in correction", "Galatians 6"],
          ["Self-control in training", "1 Corinthians 9"],
        ),
      },
      {
        id: "gratitude", title: "Practicing Gratitude", art: 7,
        description: "One healed man turns back to say thank you. Begin there, then explore how people remember God’s gifts in plenty and in need.",
        days: readings(
          ["The one who came back", "Luke 17"],
          ["Remembering in times of plenty", "Deuteronomy 8"],
          ["A song at the gates", "Psalm 100"],
          ["A meal in the wilderness", "John 6"],
          ["A gift for a community", "2 Corinthians 9"],
          ["When the fig tree has no fruit", "Habakkuk 3"],
          ["Counting mercies", "Psalm 103"],
        ),
      },
      {
        id: "rooted", title: "Rooted in Faith", art: 3,
        description: "What does trust look like over time? Spend two weeks with people who left home, waited, doubted and learned to live by faith.",
        days: readings(
          ["A tree by a stream", "Psalm 1"],
          ["Abram leaves home", "Genesis 12"],
          ["Under the stars", "Genesis 15"],
          ["Bread for each morning", "Exodus 16"],
          ["Ruth’s decision", "Ruth 1"],
          ["A long wait", "Psalm 40"],
          ["Three friends before a king", "Daniel 3"],
          ["A house on rock", "Matthew 7"],
          ["A father asks for help", "Mark 9"],
          ["Branches on the vine", "John 15"],
          ["Trust and action", "James 2"],
          ["A cloud of witnesses", "Hebrews 11", "Hebrews 12"],
          ["Rooted in Christ", "Colossians 2"],
          ["A faith passed on", "2 Timothy 1"],
        ),
      },
      {
        id: "life", title: "The Life of Jesus", art: 6,
        description: "Follow the Gospel accounts from the announcement of Jesus’ birth to the road to Emmaus and a breakfast by the sea.",
        days: readings(
          ["Two births announced", "Luke 1"],
          ["Shepherds at a manger", "Luke 2"],
          ["Visitors from the east", "Matthew 2"],
          ["At the Jordan", "Matthew 3"],
          ["Into the wilderness", "Luke 4"],
          ["The first disciples", "John 1"],
          ["A wedding at Cana", "John 2"],
          ["A visitor at night", "John 3"],
          ["A well in Samaria", "John 4"],
          ["A crowded house", "Mark 2"],
          ["Blessings on a hillside", "Matthew 5"],
          ["Treasures and worries", "Matthew 6"],
          ["Two foundations", "Matthew 7"],
          ["Across the lake", "Mark 4"],
          ["Two daughters", "Mark 5"],
          ["A meal for thousands", "Mark 6"],
          ["Peter’s answer", "Mark 8"],
          ["On the mountain", "Mark 9"],
          ["On the road to Jericho", "Luke 10"],
          ["Lost and found", "Luke 15"],
          ["Outside Lazarus’ tomb", "John 11"],
          ["Entering Jerusalem", "Luke 19"],
          ["The greatest commandment", "Mark 12"],
          ["Washing feet", "John 13"],
          ["A meal and a garden", "Luke 22"],
          ["Before Pilate", "John 18"],
          ["The crucifixion", "John 19"],
          ["The road to Emmaus", "Luke 24"],
          ["Thomas sees Jesus", "John 20"],
          ["Breakfast on the shore", "John 21"],
        ),
      },
      {
        id: "wisdom", title: "A Month in Proverbs", art: "wisdom",
        description: "One chapter each day for 31 days. Listen for the advice that keeps returning about our words, our work and the company we keep.",
        days: consecutive(chapters.filter(key => key.startsWith("Proverbs "))),
      },
      {
        id: "gospels", title: "The Four Gospels", art: 8,
        description: "Read Matthew, Mark, Luke and John in turn. Compare the moments each writer lingers over in one or two chapters a day.",
        days: consecutive(gospels, 60),
      },
      {
        id: "psalms", title: "A Psalm a Day", art: 9,
        description: "Read all 150 psalms in order. Some days bring a few lines of praise, others a long lament or a retelling of Israel’s history.",
        days: consecutive(chapters.filter(key => key.startsWith("Psalm "))),
      },
      {
        id: "new-testament", title: "The New Testament", art: 10,
        description: "Read from Matthew to Revelation in 90 days. Follow the first churches from their beginnings in Acts into the letters written to them.",
        days: consecutive(nt, 90),
      },
      {
        id: "whole-bible", title: "The Bible in a Year", art: 11,
        description: "Read all 66 books in order, from Genesis to Revelation. Three or four chapters a day take you through the Bible in 365 days.",
        days: consecutive(chapters, 365),
      },
      {
        id: "chronological", title: "The Bible in Chronological Order", art: "journey",
        description: "Follow the story of Scripture in a year. Read psalms alongside David’s life and letters alongside Acts. Each chapter appears once. Some dates are uncertain, so related writings are grouped by theme and period.",
        days: chronological(),
      },
    ];
  }

  let catalog;
  window.BSBPlanCatalog = () => catalog ??= buildCatalog();
})();
