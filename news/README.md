# הדף היומי – אתר אקטואליה פרטי

אתר סטטי (HTML/CSS/JS, בלי שרת) שמתעדכן אוטומטית כל בוקר בעזרת GitHub Actions.

- **עובדה יומית**: מתוך `data/facts.json`. עובדה לא חוזרת עד שכל המאגר נוצל.
- **חידה יומית**: מתוך `data/riddles.json`, עם כפתור להצגת הפתרון.
- **חדשות מהעולם**: אקטואליה, ביטחון, טכנולוגיה, כלכלה, מדע, והיסטוריה ("היום בהיסטוריה" מוויקיפדיה). הכותרות נמשכות מפידי RSS ומקושרות לכתבה המקורית.
- **ארכיון**: כל יום נשמר ב-`data/days/YYYY-MM-DD.json`. אפשר לעיין לפי ימים, לראות את כל העובדות, החידות או הכתבות, לחפש ולקפוץ לתאריך.

## איך זה עובד
`.github/workflows/news-daily.yml` מריץ את `scripts/update.mjs` פעמיים ביום (בבוקר ואחר הצהריים). הסקריפט שומר את הגיליון של היום ועושה commit לריפו.
אפשר להריץ אותו ידנית: Actions ← Daily news digest ← Run workflow.

## הוספת תוכן
- עובדות חדשות: מוסיפים אובייקט ל-`data/facts.json` (`id`, `title`, `text`, `category`, `place`).
- חידות חדשות: מוסיפים ל-`data/riddles.json` (`id`, `question`, `answer`, `level`, `type`).
- מקורות חדשות: עורכים את `CATEGORIES` בראש `scripts/update.mjs`.

## הרצה מקומית
```
cd news && python3 -m http.server 8000   # ואז http://localhost:8000
node scripts/update.mjs                   # עדכון ידני של היום
```
