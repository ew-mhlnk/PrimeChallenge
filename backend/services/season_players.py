"""Игроки для предиктов на сезон 2027: порядок по рейтингу на конец 2026 года (ATP и WTA, после последней недели сезона).

Справочник players здесь не подходит: в нём нет рейтинга и карьерных отметок, а набор меняется из админки.
Строка: имя EN | имя | фамилия | страна ISO | отметки.
Отметки: S — уже выигрывал Большой шлем в одиночке, T — уже был в топ-10. От них зависят вопросы «впервые».
Русские имена пишем так же, как в сетках турниров. Ключ игрока (он лежит в ответах) получается из имени EN, поэтому EN после запуска не меняем.
"""
from __future__ import annotations

_MEN = """
Alexander Zverev|Александр|Зверев|DE|ST
Jannik Sinner|Янник|Синнер|IT|ST
Carlos Alcaraz|Карлос|Алькарас|ES|ST
Ben Shelton|Бен|Шелтон|US|T
Daniil Medvedev|Даниил|Медведев|RU|ST
Arthur Fils|Артюр|Фис|FR|T
Flavio Cobolli|Флавио|Коболли|IT|T
Frances Tiafoe|Фрэнсис|Тиафо|US|T
Taylor Fritz|Тейлор|Фриц|US|T
Rafael Jodar|Рафаэль|Ходар|ES|T
Alex de Minaur|Алекс|Де Минор|AU|T
Novak Djokovic|Новак|Джокович|RS|ST
Tommy Paul|Томми|Пол|US|T
Jiri Lehecka|Иржи|Легечка|CZ|
Jakub Mensik|Якуб|Меншик|CZ|
Alejandro Davidovich Fokina|Алехандро|Давидович Фокина|ES|
Felix Auger-Aliassime|Феликс|Оже-Альяссим|CA|T
Casper Ruud|Каспер|Рууд|NO|T
Brandon Nakashima|Брэндон|Накашима|US|
Francisco Cerundolo|Франсиско|Серундоло|AR|
Luciano Darderi|Лучано|Дардери|IT|
Learner Tien|Лёрнер|Тиен|US|
Andrey Rublev|Андрей|Рублёв|RU|T
Karen Khachanov|Карен|Хачанов|RU|T
Alexander Bublik|Александр|Бублик|KZ|T
Valentin Vacherot|Валентен|Вашеро|MC|
Lorenzo Musetti|Лоренцо|Музетти|IT|T
Alexander Blockx|Александер|Блокс|BE|
Tomas Martin Etcheverry|Томас Мартин|Этчеверри|AR|
Hubert Hurkacz|Хуберт|Хуркач|PL|T
Alejandro Tabilo|Алехандро|Табило|CL|
Ignacio Buse|Игнасио|Бусе|PE|
Luca Van Assche|Лука|Ван Аш|FR|
Arthur Fery|Артур|Фери|GB|
Alex Michelsen|Алекс|Микельсен|US|
Stefanos Tsitsipas|Стефанос|Циципас|GR|T
Matteo Arnaldi|Маттео|Арнальди|IT|
Ugo Humbert|Уго|Умбер|FR|
Jan-Lennard Struff|Ян-Леннард|Штруфф|DE|
Botic van de Zandschulp|Ботик|Ван де Зандсхульп|NL|
Nuno Borges|Нуну|Боржеш|PT|
Matteo Berrettini|Маттео|Берреттини|IT|T
Daniel Merida|Даниэль|Мерида|ES|
Zizou Bergs|Зизу|Бергс|BE|
Quentin Halys|Кантен|Алис|FR|
Joao Fonseca|Жоао|Фонсека|BR|
Thiago Agustin Tirante|Тьяго Агустин|Тиранте|AR|
Arthur Gea|Артюр|Геа|FR|
Mariano Navone|Мариано|Навоне|AR|
Tallon Griekspoor|Таллон|Грикспур|NL|
Denis Shapovalov|Денис|Шаповалов|CA|T
Cameron Norrie|Кэмерон|Норри|GB|T
Sebastian Baez|Себастьян|Баес|AR|
Juan Manuel Cerundolo|Хуан Мануэль|Серундоло|AR|
Raphael Collignon|Рафаэль|Коллиньон|BE|
Jaime Faria|Жайме|Фария|PT|
Arthur Rinderknech|Артюр|Риндеркнеш|FR|
Tomas Machac|Томаш|Махач|CZ|
Adrian Mannarino|Адриан|Маннарино|FR|
Adolfo Daniel Vallejo|Адольфо Даниэль|Вальехо|PY|
Mattia Bellucci|Маттиа|Беллуччи|IT|
Fabian Marozsan|Фабиан|Марожан|HU|
Miomir Kecmanovic|Миомир|Кецманович|RS|
Rinky Hijikata|Ринки|Хиджиката|AU|
Camilo Ugo Carabelli|Камило|Уго Карабелли|AR|
Yannick Hanfmann|Янник|Ханфманн|DE|
Ethan Quinn|Итан|Куинн|US|
Vit Kopriva|Вит|Коприва|CZ|
Facundo Diaz Acosta|Факундо|Диас Акоста|AR|
Jaume Munar|Хауме|Муньяр|ES|
Martin Landaluce|Мартин|Ландалусе|ES|
Daniel Altmaier|Даниэль|Альтмайер|DE|
Alex Molcan|Алекс|Молчан|SK|
Roman Safiullin|Роман|Сафиуллин|RU|
Terence Atmane|Теренс|Атман|FR|
Pablo Carreno Busta|Пабло|Карреньо Буста|ES|T
Zachary Svajda|Закари|Свайда|US|
Hamad Medjedovic|Хамад|Меджедович|RS|
Roman Andres Burruchaga|Роман Андрес|Бурручага|AR|
Titouan Droguet|Титуан|Дроге|FR|
Kamil Majchrzak|Камиль|Майхшак|PL|
Nikoloz Basilashvili|Николоз|Басилашвили|GE|
James Duckworth|Джеймс|Дакворт|AU|
Aleksandar Kovacevic|Александар|Ковачевич|US|
Coleman Wong|Коулмен|Вонг|HK|
Kyrian Jacquet|Кириан|Жаке|FR|
Thiago Seyboth Wild|Тьяго|Сейбот Вилд|BR|
Dino Prizmic|Дино|Призмич|HR|
Toby Samuel|Тоби|Сэмюэл|GB|
Jacob Fearnley|Джейкоб|Фирнли|GB|
Damir Dzumhur|Дамир|Джумхур|BA|
Marco Trungelliti|Марко|Трунджеллити|AR|
Benjamin Bonzi|Бенжамен|Бонзи|FR|
Bu Yunchaokete||Бу Юньчаокэтэ|CN|
Jenson Brooksby|Дженсон|Бруксби|US|
Marcos Giron|Маркос|Гирон|US|
Otto Virtanen|Отто|Виртанен|FI|
Zsombor Piros|Жомбор|Пирош|HU|
Adam Walton|Адам|Уолтон|AU|
Michael Zheng|Майкл|Чжэн|US|
Marin Cilic|Марин|Чилич|HR|ST
Aleksandr Shevchenko|Александр|Шевченко|KZ|
Sebastian Korda|Себастьян|Корда|US|
Martin Damm|Мартин|Дамм|US|
Jesper de Jong|Йеспер|Де Йонг|NL|
Wu Yibing||Ву Йибин|CN|
Nishesh Basavareddy|Нишеш|Басаваредди|US|
Corentin Moutet|Корентен|Муте|FR|
Lorenzo Sonego|Лоренцо|Сонего|IT|
Valentin Royer|Валентен|Ройе|FR|
Alexei Popyrin|Алексей|Попырин|AU|
Moise Kouame|Моиз|Куаме|FR|
Grigor Dimitrov|Григор|Димитров|BG|T
Rei Sakamoto|Рэй|Сакамото|JP|
Federico Cina|Федерико|Чина|IT|
Giovanni Mpetshi Perricard|Джованни|Мпетши Перрикар|FR|
Jerome Kym|Жером|Ким|CH|
Darwin Blanch|Дарвин|Бланш|US|
Jack Draper|Джек|Дрейпер|GB|T
Holger Rune|Хольгер|Руне|DK|T
"""

_WOMEN = """
Elena Rybakina|Елена|Рыбакина|KZ|ST
Mirra Andreeva|Мирра|Андреева|RU|ST
Aryna Sabalenka|Арина|Соболенко|BY|ST
Coco Gauff|Коко|Гауфф|US|ST
Jessica Pegula|Джессика|Пегула|US|T
Elina Svitolina|Элина|Свитолина|UA|T
Linda Noskova|Линда|Носкова|CZ|ST
Karolina Muchova|Каролина|Мухова|CZ|T
Iga Swiatek|Ига|Швентек|PL|ST
Marta Kostyuk|Марта|Костюк|UA|T
Diana Shnaider|Диана|Шнайдер|RU|
Maja Chwalinska|Майя|Хвалинска|PL|
Iva Jovic|Ива|Йович|US|
Elise Mertens|Элизе|Мертенс|BE|
Alexandra Eala|Александра|Эала|PH|
Sorana Cirstea|Сорана|Кырстя|RO|
Naomi Osaka|Наоми|Осака|JP|ST
Leylah Fernandez|Лейла|Фернандес|CA|
Madison Keys|Мэдисон|Киз|US|ST
Belinda Bencic|Белинда|Бенчич|CH|T
Victoria Mboko|Виктория|Мбоко|CA|T
Zheng Qinwen||Чжэн Циньвэнь|CN|T
Amanda Anisimova|Аманда|Анисимова|US|T
Marie Bouzkova|Мария|Боузкова|CZ|
Jelena Ostapenko|Алёна|Остапенко|LV|ST
Anna Kalinskaya|Анна|Калинская|RU|
Emma Navarro|Эмма|Наварро|US|T
Anastasia Potapova|Анастасия|Потапова|AT|
Maria Sakkari|Мария|Саккари|GR|T
Nikola Bartunkova|Никола|Бартунькова|CZ|
Ekaterina Alexandrova|Екатерина|Александрова|RU|T
Ann Li|Энн|Ли|US|
Sara Bejlek|Сара|Бейлек|CZ|
Diane Parry|Диан|Парри|FR|
Jasmine Paolini|Жасмин|Паолини|IT|T
Peyton Stearns|Пейтон|Стирнс|US|
Talia Gibson|Талия|Гибсон|AU|
Wang Xinyu||Ван Синьюй|CN|
Donna Vekic|Донна|Векич|HR|
Liudmila Samsonova|Людмила|Самсонова|RU|
Ashlyn Krueger|Эшлин|Крюгер|US|
Daria Snigur|Дарья|Снигур|UA|
Magda Linette|Магда|Линетт|PL|
Hailey Baptiste|Хейли|Баптист|US|
Katerina Siniakova|Катержина|Синякова|CZ|
Kimberly Birrell|Кимберли|Биррелл|AU|
Cristina Bucsa|Кристина|Букша|ES|
Barbora Krejcikova|Барбора|Крейчикова|CZ|ST
Katie Boulter|Кэти|Бултер|GB|
Magdalena Frech|Магдалена|Фрех|PL|
Sonay Kartal|Сонай|Картал|GB|
Karolina Pliskova|Каролина|Плишкова|CZ|T
Lilli Tagger|Лилли|Таггер|AT|
Yuliia Starodubtseva|Юлия|Стародубцева|UA|
Paula Badosa|Паула|Бадоса|ES|T
Clara Tauson|Клара|Таусон|DK|
Alycia Parks|Алисия|Паркс|US|
Kamilla Rakhimova|Камилла|Рахимова|UZ|
Janice Tjen|Дженис|Тьен|ID|
Zeynep Sonmez|Зейнеп|Сонмез|TR|
Yulia Putintseva|Юлия|Путинцева|KZ|
Lanlana Tararudee|Ланлана|Тараруди|TH|
Caty McNally|Кэти|Макнелли|US|
Tatjana Maria|Татьяна|Мария|DE|
Anhelina Kalinina|Ангелина|Калинина|UA|
Claire Liu|Клэр|Лю|US|
Elena-Gabriela Ruse|Елена-Габриэла|Русе|RO|
Camila Osorio|Камила|Осорио|CO|
Maria Timofeeva|Мария|Тимофеева|UZ|
Kaitlin Quevedo|Кейтлин|Кеведо|ES|
Elisabetta Cocciaretto|Элизабетта|Коччаретто|IT|
Tamara Korpatsch|Тамара|Корпач|DE|
Daria Kasatkina|Дарья|Касаткина|AU|T
Anna Bondar|Анна|Бондарь|HU|
Mayar Sherif|Маяр|Шериф|EG|
Bianca Andreescu|Бьянка|Андрееску|CA|ST
Alina Korneeva|Алина|Корнеева|RU|
Oleksandra Oliynykova|Александра|Олийникова|UA|
Mananchaya Sawangkaew|Мананчая|Савангкаев|TH|
Katie Volynets|Кэти|Волынец|US|
Jaqueline Cristian|Жаклин|Кристиан|RO|
Wang Xiyu||Ван Сиюй|CN|
Alina Charaeva|Алина|Чараева|AM|
Antonia Ruzic|Антония|Ружич|HR|
Tereza Valentova|Тереза|Валентова|CZ|
Harriet Dart|Харриет|Дарт|GB|
Polina Kudermetova|Полина|Кудерметова|UZ|
Aliaksandra Sasnovich|Александра|Саснович|BY|
Maya Joint|Майя|Джойнт|AU|
Taylor Townsend|Тейлор|Таунсенд|US|
Viktorija Golubic|Виктория|Голубич|CH|
Zhang Shuai||Чжан Шуай|CN|
Sinja Kraus|Синья|Краус|AT|
Darja Vidmanova|Дарья|Видманова|CZ|
Taylah Preston|Тейла|Престон|AU|
Francesca Jones|Франческа|Джонс|GB|
Anna Blinkova|Анна|Блинкова|FR|
Anastasia Zakharova|Анастасия|Захарова|RU|
Dayana Yastremska|Даяна|Ястремская|UA|
Jessica Bouzas Maneiro|Джессика|Бузас Манейро|ES|
Solana Sierra|Солана|Сьерра|AR|
Kristina Liutova|Кристина|Лютова|RU|
Emma Raducanu|Эмма|Радукану|GB|ST
McCartney Kessler|Маккартни|Кесслер|US|
Petra Marcinko|Петра|Марцинко|HR|
Laura Samson|Лаура|Самсон|CZ|
Sloane Stephens|Слоан|Стивенс|US|ST
Moyuka Uchijima|Моюка|Учижима|JP|
Joanna Garland|Джоанна|Гарланд|TW|
Mia Pohankova|Мия|Поханкова|SK|
Clara Burel|Клара|Бюрель|FR|
Robin Montgomery|Робин|Монтгомери|US|
Jeline Vandromme|Желин|Вандромме|BE|
Emerson Jones|Эмерсон|Джонс|AU|
Elsa Jacquemot|Эльза|Жакемо|FR|
Lois Boisson|Лоис|Буассон|FR|
Eva Lys|Ева|Лис|DE|
"""


def _parse(raw: str) -> list[dict]:
    out = []
    for rank, line in enumerate(raw.strip().splitlines(), 1):
        en, first, last, country, marks = line.split("|")
        out.append({
            "key": en.lower().replace(" ", "-"),
            "en": en,
            "name": f"{first} {last}".strip(),
            "short": f"{first[0]}. {last}" if first else last,
            "country": country,
            "order": rank,
            "slam": "S" in marks,
            "top10": "T" in marks,
        })
    return out


PLAYERS: dict[str, list[dict]] = {"m": _parse(_MEN), "w": _parse(_WOMEN)}
BY_KEY: dict[str, dict[str, dict]] = {side: {p["key"]: p for p in rows} for side, rows in PLAYERS.items()}
