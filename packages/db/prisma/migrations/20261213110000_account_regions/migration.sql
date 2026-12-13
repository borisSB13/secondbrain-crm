-- Régions commerciales des comptes : France / EMEA → Europe, NORAM, LATAM, JAPAC (déduites du pays quand il est renseigné ; Europe couvre Moyen-Orient et Afrique).
UPDATE accounts SET region = CASE
  WHEN lower(trim(country)) IN ('us', 'usa', 'u.s.', 'u.s.a.', 'united states', 'united states of america', 'etats-unis', 'états-unis', 'etats unis', 'canada') THEN 'NORAM'
  WHEN lower(trim(country)) IN ('mexico', 'mexique', 'brazil', 'brasil', 'bresil', 'brésil', 'argentina', 'argentine', 'colombia', 'colombie', 'chile', 'chili', 'peru', 'perou', 'pérou', 'uruguay', 'venezuela', 'ecuador', 'equateur', 'bolivia', 'bolivie', 'paraguay', 'costa rica', 'panama', 'guatemala', 'cuba', 'dominican republic', 'puerto rico') THEN 'LATAM'
  WHEN lower(trim(country)) IN ('japan', 'japon', 'china', 'chine', 'india', 'inde', 'australia', 'australie', 'new zealand', 'nouvelle-zelande', 'nouvelle-zélande', 'singapore', 'singapour', 'south korea', 'korea', 'coree du sud', 'corée du sud', 'vietnam', 'thailand', 'thailande', 'thaïlande', 'indonesia', 'indonesie', 'indonésie', 'malaysia', 'malaisie', 'philippines', 'taiwan', 'hong kong', 'pakistan') THEN 'JAPAC'
  WHEN trim(country) <> '' THEN 'Europe'
  WHEN region IN ('France', 'EMEA', 'Europe', 'france', 'emea') THEN 'Europe'
  ELSE region END;
