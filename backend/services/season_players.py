"""Игроки для предсказаний на сезон 2027: порядок по рейтингу на конец 2026 года (ATP и WTA, после последней недели сезона).

Рейтинга и карьерных отметок в справочнике players нет, поэтому они здесь. Остальных игроков добавляет player_directory.
Строка: имя EN | имя | фамилия | страна ISO | отметки.
Отметки: S — уже выигрывал Большой шлем в одиночке, T — уже был в топ-10. От них зависят вопросы «впервые».
Первые 150 строк стоят ровно на своём месте в рейтинге от 17 декабря 2026 года, дальше без номера: заметные игроки, которые сейчас ниже.
Русские имена пишем так же, как в сетках турниров. Ключ игрока (он лежит в ответах) получается из имени EN, поэтому EN после запуска не меняем.
"""
from __future__ import annotations

import re

_MEN = """
Alexander Zverev|Александр|Зверев|DE|ST
Jannik Sinner|Янник|Синнер|IT|ST
Carlos Alcaraz|Карлос|Алькарас|ES|ST
Ben Shelton|Бен|Шелтон|US|T
Daniil Medvedev|Даниил|Медведев|RU|ST
Arthur Fils|Артур|Фис|FR|T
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
Learner Tien|Лернер|Тиен|US|
Andrey Rublev|Андрей|Рублёв|RU|T
Karen Khachanov|Карен|Хачанов|RU|T
Alexander Bublik|Александр|Бублик|KZ|T
Valentin Vacherot|Валентин|Вашеро|MC|
Lorenzo Musetti|Лоренцо|Музетти|IT|T
Alexander Blockx|Александр|Блокс|BE|
Tomas Martin Etcheverry|Томас Мартин|Этчеверри|AR|
Hubert Hurkacz|Хуберт|Хуркач|PL|T
Alejandro Tabilo|Алехандро|Табило|CL|
Ignacio Buse|Игнасио|Бусе|PE|
Luca Van Assche|Люка|ван Аш|FR|
Arthur Fery|Артур|Фери|GB|
Alex Michelsen|Алекс|Микельсен|US|
Stefanos Tsitsipas|Стефанос|Циципас|GR|T
Matteo Arnaldi|Маттео|Арнальди|IT|
Ugo Humbert|Уго|Умбер|FR|
Jan-Lennard Struff|Ян-Леннард|Штруфф|DE|
Botic van de Zandschulp|Ботик|Ван де Зандсхульп|NL|
Nuno Borges|Нуно|Боржеш|PT|
Matteo Berrettini|Маттео|Берреттини|IT|T
Daniel Merida|Даниэль|Мерида|ES|
Zizou Bergs|Зизу|Бергс|BE|
Quentin Halys|Кентен|Алис|FR|
Joao Fonseca|Жоао|Фонсека|BR|
Thiago Agustin Tirante|Тьяго Агустин|Тиранте|AR|
Arthur Gea|Артур|Геа|FR|
Mariano Navone|Мариано|Навоне|AR|
Tallon Griekspoor|Таллон|Грикспур|NL|
Denis Shapovalov|Денис|Шаповалов|CA|T
Cameron Norrie|Кэмерон|Норри|GB|T
Sebastian Baez|Себастьян|Баес|AR|
Juan Manuel Cerundolo|Хуан Мануэль|Серундоло|AR|
Raphael Collignon|Рафаэль|Коллиньон|BE|
Jaime Faria|Жайме|Фария|PT|
Arthur Rinderknech|Артур|Риндеркнеш|FR|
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
Aleksandar Kovacevic|Александр|Ковачевич|US|
Coleman Wong|Коулман|Вонг|HK|
Kyrian Jacquet|Кириан|Жаке|FR|
Thiago Seyboth Wild|Тьяго|Сейбот Уайлд|BR|
Dino Prizmic|Дино|Призмич|HR|
Toby Samuel|Тоби|Самуэль|GB|
Jacob Fearnley|Джейкоб|Фирнли|GB|
Damir Dzumhur|Дамир|Джумхур|BA|
Marco Trungelliti|Марко|Трунджеллити|AR|
Benjamin Bonzi|Бенжамен|Бонзи|FR|
Bu Yunchaokete||Юнчаокете Бу|CN|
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
Lloyd Harris|Ллойд|Харрис|ZA|
Jesper de Jong|Йеспер|Де Йонг|NL|
Wu Yibing||Ву Йибин|CN|
Hugo Dellien|Уго|Делльен|BO|
Nishesh Basavareddy|Нишеш|Басаваредди|US|
Corentin Moutet|Корентен|Муте|FR|
Lorenzo Sonego|Лоренцо|Сонего|IT|
Hugo Gaston|Уго|Гастон|FR|
Dalibor Svrcina|Далибор|Сврчина|CZ|
Clement Chidekh|Клеман|Шидех|FR|
Jan Choinski|Ян|Чоински|GB|
Henrique Rocha|Энрике|Роша|PT|
Dane Sweeny|Дэйн|Суини|AU|
Christopher O'Connell|Кристофер|О'Коннелл|AU|
Jurij Rodionov|Юрий|Родионов|AT|
Pedro Martinez|Педро|Мартинес Портеро|ES|
Valentin Royer|Валентин|Ройе|FR|
Sebastian Ofner|Себастьян|Офнер|AT|
Emilio Nava|Эмилио|Нава|US|
Borna Gojo|Борна|Гойо|HR|
Francesco Passaro|Франческо|Пассаро|IT|
Sho Shimabukuro|Шо|Шимабукуро|JP|
Laslo Djere|Ласло|Дьере|RS|
Alexei Popyrin|Алексей|Попырин|AU|
Nicolas Mejia|Николас|Мехия|CO|
Tristan Schoolkate|Тристан|Скулкейт|AU|
Shintaro Mochizuki|Шинтаро|Мочизуки|JP|
Nikolas Sanchez Izquierdo|Николас|Санчес Искьердо|ES|
Max Alcala Gurri|Макс|Алькала Гурри|ES|
Stefanos Sakellaridis|Стефанос|Сакелларидис|GR|
Moise Kouame|Моиз|Куаме|FR|
Gustavo Heide|Густаво|Хейде|BR|
Grigor Dimitrov|Григор|Димитров|BG|T
Francisco Comesana|Франсиско|Комесана|AR|
Rei Sakamoto|Рей|Сакамото|JP|
SoonWoo Kwon|Сун Ву|Квон|KR|
Aleksandar Vukic|Александар|Вукич|AU|
Federico Cina|Федерико|Чина|IT|
Giovanni Mpetshi Perricard|Джованни|Мпетши Перрикар|FR|
Matej Dodig|Матей|Додиг|HR|
Andrea Pellegrino|Андреа|Пеллегрино|IT|
Pablo Llamas Ruiz|Пабло|Льямас Руис|ES|
Jerome Kym|Джером|Ким|CH|
Marton Fucsovics|Мартон|Фучович|HU|
Vilius Gaubas|Вилиус|Гаубас|LT|
Darwin Blanch|Дарвин|Бланш|US|
Jack Draper|Джек|Дрейпер|GB|T
Holger Rune|Хольгер|Руне|DK|T
Pavel Kotov|Павел|Котов|RU|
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
Marie Bouzkova|Мари|Боузкова|CZ|
Jelena Ostapenko|Алена|Остапенко|LV|ST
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
Peyton Stearns|Пэйтон|Стирнс|US|
Talia Gibson|Талия|Гибсон|AU|
Wang Xinyu||Синьюй Ван|CN|
Donna Vekic|Донна|Векич|HR|
Liudmila Samsonova|Людмила|Самсонова|RU|
Ashlyn Krueger|Эшлин|Крюгер|US|
Daria Snigur|Дарья|Снигур|UA|
Magda Linette|Магда|Линетт|PL|
Hailey Baptiste|Хейли|Баптист|US|
Katerina Siniakova|Катерина|Синякова|CZ|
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
Claire Liu|Клэр|Лью|US|
Elena-Gabriela Ruse|Елена Габриэла|Русе|RO|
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
Oleksandra Oliynykova|Александра|Олейникова|UA|
Mananchaya Sawangkaew|Мананчая|Савангкаев|TH|
Katie Volynets|Кэти|Волынец|US|
Jaqueline Cristian|Жаклин|Кристиан|RO|
Wang Xiyu||Сиюй Ван|CN|
Alina Charaeva|Алина|Чараева|AM|
Antonia Ruzic|Антония|Ружич|HR|
Tereza Valentova|Тереза|Валентова|CZ|
Harriet Dart|Хэрриет|Дарт|GB|
Polina Kudermetova|Полина|Кудерметова|UZ|
Aliaksandra Sasnovich|Александра|Саснович|BY|
Maya Joint|Майя|Джойнт|AU|
Taylor Townsend|Тейлор|Таунсенд|US|
Viktorija Golubic|Виктория|Голубич|CH|
Zhang Shuai||Чжан Шуай|CN|
Sinja Kraus|Синья|Краус|AT|
Darja Vidmanova|Дарья|Видманова|CZ|
Taylah Preston|Тэйла|Престон|AU|
Francesca Jones|Франческа|Джонс|GB|
Anna Blinkova|Анна|Блинкова|FR|
Anastasia Zakharova|Анастасия|Захарова|RU|
Dayana Yastremska|Даяна|Ястремская|UA|
Jessica Bouzas Maneiro|Джессика|Бузас Манейро|ES|
Fiona Ferro|Фиона|Ферро|FR|
Leyre Romero Gormaz|Лейре|Ромеро Гормас|ES|
Panna Udvardy|Панна|Удварди|HU|
Solana Sierra|Солана|Сьерра|AR|
Kristina Liutova|Кристина|Лютова|RU|
Leolia Jeanjean|Леолия|Жанжан|FR|
Emma Raducanu|Эмма|Радукану|GB|ST
Lisa Pigato|Лиза|Пигато|IT|
McCartney Kessler|Маккартни|Кесслер|US|
Petra Marcinko|Петра|Марцинко|HR|
Lucrezia Stefanini|Лукреция|Стефанини|IT|
Hanne Vandewinkel|Ханне|Вандевинкель|BE|
Julia Grabher|Юлия|Грабер|AT|
Renata Zarazua|Рената|Сарасуа|MX|
Laura Samson|Лаура|Самсон|CZ|
Sloane Stephens|Слоан|Стивенс|US|ST
Katarzyna Kawa|Катажина|Кава|PL|
Noma Noha Akugue|Нома|Ноха Акуге|DE|
Moyuka Uchijima|Моюка|Учижима|JP|
Joanna Garland|Джоанна|Гарланд|TW|
Tatiana Prozorova|Татьяна|Прозорова|RU|
Veronika Podrez|Вероника|Подрез|UA|
Oksana Selekhmeteva|Оксана|Селехметьева|ES|
Mia Pohankova|Мия|Поханкова|SK|
Clara Burel|Клара|Бюрель|FR|
Kayla Day|Кайла|Дэй|US|
Alexandra Shubladze|Александра|Шубладзе|RU|
Elvina Kalieva|Эльвина|Калиева|US|
Mary Stoiana|Мэри|Стояна|US|
Elizara Yaneva|Элизара|Янева|BG|
Julia Riera|Юлия|Риера|AR|
Lucia Bronzetti|Лючия|Бронцетти|IT|
Marina Bassols Ribera|Марина|Бассолс Рибера|ES|
Rebeka Masarova|Ребекка|Масарова|CH|
Guiomar Maristany Zuleta De Reales|Гуйомар|Маристани Сулета Де Реалес|ES|
Robin Montgomery|Робин|Монтгомери|US|
Dominika Salkova|Доминика|Шалкова|CZ|
Alice Tubello|Алис|Тубелло|FR|
Andrea Lazaro Garcia|Андреа|Лазаро Гарсия|ES|
Katie Swan|Кэти|Суон|GB|
Teodora Kostovic|Теодора|Костович|RS|
Simona Waltert|Симона|Вальтерт|CH|
Jeline Vandromme|Желин|Вандромме|BE|
Carol Young Suh Lee|Кэрол Ян Су|Ли|US|
Darja Semenistaja|Дарья|Семенистая|LV|
Shi Han||Хань Ши|CN|
Emerson Jones|Эмерсон|Джонс|AU|
Veronika Erjavec|Вероника|Эрьявец|SI|
Tamara Zidansek|Тамара|Зиданшек|SI|
Elsa Jacquemot|Эльза|Жакемо|FR|
Lois Boisson|Лойс|Буассон|FR|
Eva Lys|Ева|Лис|DE|
"""


def _short_en(en: str, first: str) -> str:
    """«Jannik Sinner» → «J. Sinner». Сколько слов занимает имя, видно по русскому написанию; без имени (Бу Юньчаокэтэ) не сокращаем"""
    words = en.split()
    given = min(len(first.split()), len(words) - 1)
    return f"{en[0]}. {' '.join(words[given:])}" if given else en


def _parse(raw: str) -> list[dict]:
    out = []
    for rank, line in enumerate(raw.strip().splitlines(), 1):
        en, first, last, country, marks = line.split("|")
        out.append({
            "key": en.lower().replace(" ", "-"),
            "en": en,
            "name": f"{first} {last}".strip(),
            "short": f"{first[0]}. {last}" if first else last,
            "short_en": _short_en(en, first),
            "country": country,
            "order": rank,
            "slam": "S" in marks,
            "top10": "T" in marks,
        })
    return out


PLAYERS: dict[str, list[dict]] = {"m": _parse(_MEN), "w": _parse(_WOMEN)}

# Кто ещё выигрывал Большой шлем (S) или был в топ-10 (T) за последние двадцать лет, но в список выше не вошёл.
# Сами по себе эти игроки в опросе не появляются: отметки достаются тем из них, кто есть в справочнике players.
_CAREER_MEN = """
S: Rafael Nadal, Roger Federer, Andy Murray, Stan Wawrinka, Stanislas Wawrinka, Juan Martin del Potro, Dominic Thiem
T: Stefanos Tsitsipas, Matteo Berrettini, Kei Nishikori, Milos Raonic, David Goffin, Kevin Anderson, John Isner, Jack Sock,
 Lucas Pouille, Roberto Bautista Agut, Pablo Carreno Busta, Diego Schwartzman, Fabio Fognini, Gael Monfils, Richard Gasquet,
 Gilles Simon, Jo-Wilfried Tsonga, Tomas Berdych, David Ferrer, Cameron Norrie, Denis Shapovalov, Ernests Gulbis,
 Nicolas Almagro, Janko Tipsarevic, Juan Monaco, Mardy Fish, Fernando Verdasco, Mikhail Youzhny, Jurgen Melzer,
 Marcos Baghdatis, Nikolay Davydenko, Robin Soderling
"""
_CAREER_WOMEN = """
S: Serena Williams, Venus Williams, Maria Sharapova, Victoria Azarenka, Petra Kvitova, Simona Halep, Angelique Kerber,
 Garbine Muguruza, Jelena Ostapenko, Sofia Kenin, Bianca Andreescu, Ashleigh Barty, Caroline Wozniacki, Barbora Krejcikova,
 Marketa Vondrousova, Madison Keys, Samantha Stosur, Svetlana Kuznetsova, Francesca Schiavone, Marion Bartoli, Li Na,
 Flavia Pennetta, Ana Ivanovic, Kim Clijsters
T: Karolina Pliskova, Kiki Bertens, Belinda Bencic, Maria Sakkari, Ons Jabeur, Paula Badosa, Anett Kontaveit, Daria Kasatkina,
 Caroline Garcia, Veronika Kudermetova, Beatriz Haddad Maia, Danielle Collins, Emma Navarro, Zheng Qinwen, Jasmine Paolini,
 Julia Goerges, Johanna Konta, CoCo Vandeweghe, Kristina Mladenovic, Dominika Cibulkova, Agnieszka Radwanska,
 Carla Suarez Navarro, Timea Bacsinszky, Lucie Safarova, Eugenie Bouchard, Andrea Petkovic, Sara Errani, Roberta Vinci,
 Ekaterina Makarova, Jelena Jankovic, Vera Zvonareva, Amanda Anisimova, Ekaterina Alexandrova
"""


def _parse_career(raw: str) -> dict:
    """Имя → отметки. Ищем по полному имени (буквы без порядка слов) и по сокращённому, как «S. Wawrinka»"""
    from services.players_import import _norm
    out: dict = {}
    for mark, names in re.findall(r"^([ST]): (.+?)(?=^[ST]:|\Z)", raw, re.S | re.M):
        for name in names.split(","):
            words = _norm(name).split()
            marks = "ST" if mark == "S" else "T"
            out["".join(sorted("".join(words)))] = out[frozenset([words[0][0], *words[1:]])] = marks
    return out


# У части игроков в справочнике не указан тур. Чтобы Азаренко не попадала к мужчинам, определяем его по имени;
# полное имя стоит там, где одно имя носят и мужчины, и женщины. Поле tour из справочника важнее.
_MEN_NAMES = """
Alexandru, Alibek, Alvaro, Amir, Andre, Andreas, Andres, Anirudh, Anton, Ariel, Arjun, August, Austin, Bart, Beibit,
Blake, Borna, Brandon, Calvin, Carlo, Charles, Chris, Christian, Christopher, Chun, Cleeve, Connor, Constant,
Constantin, Cooper, Corentin, Daniel, Dante, David, Diego, Dmitry, Dominik, Duje, Edouard, Egor, Elliot, Emil, Evan,
Fabien, Fabio, Facundo, Federico, Felipe, Fernando, Filip, Filippo, Francisco, Geoffrey, George, Gijs, Giulio, Gregoire,
Guido, Harold, Harri, Hendrik, Henri, Henry, Horacio, Hugo, Hyeon, Inigo, Ivan, JJ, Jackson, Jacopo, Jakob, Jakub,
James, Jamie Murray, Jan, Jay, Jean-Julien, Joe, Joel, Johan, Johannus, John, John-Patrick, Joran, Joshua, Jozef, Juan,
Julian, Justin, Karol, Karue, Kevin, Leandro, Li Tu, Lloyd, Luca, Lucas, Lui, Luis, Lukas, Luke, Maks, Manuel, Marcel,
Marcelo, Marcus, Mark, Martin, Mate, Matej, Matteo, Matthew, Max, Maximilian, Maximo, Maxwell, Michael, Miguel, Mikael,
Mili, Murkel, N.Sriram, Nathaniel, Neal, Neil, Nick, Nicolas, Nikola, Norbert, Oliver, Olle, Omar, Oriol, Patrick,
Patrik, Paul, Petr, Petros, Piotr, Radu, Rafael, Rajeev, Ray, Reese, Richard, Rithvik, Robert, Robin Haase, Rohan,
Romain, Ryan, Sadio, Sander, Santiago, Sem, Seongchan, Simone, Skander, Stefan, Stefano, Theo, Theodore, Tim, Timofei,
Trey, Vasek, Vasil, Victor, Vijay, William, Yasutaka, Yoshihito, Yosuke, Younes, Yuki, Yuta
"""
_WOMEN_NAMES = """
Alice, Alicia, Alicja, Aliona, Alize, Alyssa, Amandine, Amelia, Amina, Ana, Anastasia, Anastasiia, Anastasija, Anca,
Andrea Gamiz, Andreea, Ane, Angelica, Ankita, Anna, Anna-Lena, Ariana, Arianna, Arianne, Arina, Asia, Astrid, Ava, Aya,
Barbora, Bernarda, Bethanie, Bianca, Bibiane, Camilla, Carmen, Caroline, Carson, Celine, Christina, Clervie, Conny,
Dalila, Danielle, Daria, Demi, Desirae, Destanee, Diya, Eden, Ekaterina, Elixane, Ella, Ellen, Elyse, Emeline, Emilie,
Emily, Emina, Emma, Eri, Erika, Erin, Estelle, Eudice, Eugenie, Eunhye, Eva, Fang-Hsien, Fanny, Fernanda, Freya,
Gabriela, Gabriella, Galina, Georgia, Giorgia, Giulia, Giuliana, Haley, Hanna, Hao-Ching, Hina, Hiroko, Hong, I-Hsuan,
Ines, Ingrid, Irina, Isabelle, Isis, Ivana, Jamie Loeb, Jana, Jenny, Jesika, Jessica, Jessie, Jizelle, Julia, Julie,
Justine, Kanako, Katarzyna, Kathinka, Katrina, Kimberley, Kristiana, Kristina, Lakshmi, Laquisa, Lara, Laura, Lauren,
Lea, Leonie, Lesia, Lian, Lina, Lola, Louisa, Lucia, Lucie, Luisa, Luiza, Lyudmyla, Madeleine, Madison, Magali, Maia,
Makoto, Malene, Man, Mana, Manon, Margaret, Margaux, Maria, Mariana, Martina, Martyna, Maryna, Michaela, Mihaela,
Miriam, Miyu, Momoko, Monica, Monika, Monique, Myrtille, Nadiia, Naima, Natsumi, Nauhany, Nicole, Nika, Nina, Nuria,
Oksana, Olivia, Ons, Patricia, Peangtarn, Petra, Prarthana, Priska, Quinn, Raluka, Rasheeda, Rina, Riya, Ruth, Rutuja,
Sabrina, Sara, Sarah, Sayaka, Selena, Shrivalli, Shuko, Sofya, Sonja, Sophie, Su-Wei, Tara, Tatiana, Tayisiya, Tereza,
Tessa, Tessah, Thasaporn, Timea, Tina, Tiphanie, Tori, Ulrikke, Valerie, Valeriya, Varvara, Veronika, Victoria,
Viktoria, Vitalia, Wakana, Yana, Yanina, Yara, Yasmine, Yu-Yun, Yuriko, Yvonne
"""
SIDE_BY_NAME: dict[str, str] = {
    name.strip().lower(): side for side, raw in (("m", _MEN_NAMES), ("w", _WOMEN_NAMES)) for name in raw.replace("\n", " ").split(",")}

CAREER: dict[str, dict] = {"m": _parse_career(_CAREER_MEN), "w": _parse_career(_CAREER_WOMEN)}
