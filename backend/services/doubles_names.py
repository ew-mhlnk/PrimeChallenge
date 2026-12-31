"""Русские имена тех, кто играет в основном пары: в справочник сеток и Дейли они не попадают, а в пост с расписанием нужны.

Строка: имя EN | имя RU | страна ISO. Страна нужна россиянам и белорусам: у них сайт тура флаг не показывает.
Поправить имя без выкатки можно в админке, «Пост для Telegram»: написанное там важнее этого списка.
"""

_NAMES = """
Hao-Ching Chan|Хао-Чин Чань|TW
Latisha Chan|Чань Юнжань|TW
Fang-Hsien Wu|Фан-сянь У|TW
Su-Wei Hsieh|Се Шувэй|TW
En-Shuo Liang|Ен-Шуо Лян|TW
Tereza Mihalikova|Тереза Михаликова|SK
Xinyu Jiang|Цзян Синьюй|CN
Yifan Xu|Сюй Ифань|CN
Qianhui Tang|Тан Цяньхуэй|CN
Hanyu Guo|Ханью Гуо|CN
Zhaoxuan Yang|Чжаосюань Ян|CN
Saisai Zheng|Чжэн Сайсай|CN
Shuai Zhang|Чжан Шуай|CN
Anna Danilina|Анна Данилина|KZ
Fanny Stollar|Фанни Столлар|HU
Timea Babos|Тимея Бабош|HU
Desirae Krawczyk|Дезире Кравчик|US
Asia Muhammad|Эйжа Мухаммад|US
Nicole Melichar-Martinez|Николь Мелихар-Мартинес|US
Quinn Gleason|Куинн Глисон|US
Sabrina Santamaria|Сабрина Сантамария|US
Caroline Dolehide|Кэролайн Доулхайд|US
Taylor Townsend|Тейлор Таунсенд|US
Venus Williams|Винус Уильямс|US
Ellen Perez|Эллен Перес|AU
Storm Hunter|Сторм Хантер|AU
Priscilla Hon|Присцилла Хон|AU
Olivia Gadecki|Оливия Гадеки|AU
Alexandra Osborne|Александра Осборн|AU
Giuliana Olmos|Джулиана Олмос|MX
Olivia Nicholls|Оливия Николлс|GB
Maia Lumsden|Майя Люмсден|GB
Eden Silva|Эден Силва|GB
Samantha Murray Sharan|Саманта Маррей Шаран|GB
Heather Watson|Хизер Уотсон|GB
Freya Christie|Фрея Кристи|GB
Erin Routliffe|Эрин Рутлифф|NZ
Miyu Kato|Мию Като|JP
Shuko Aoyama|Сюко Аояма|JP
Eri Hozumi|Эри Ходзуми|JP
Ena Shibahara|Ена Шибахара|JP
Makoto Ninomiya|Макото Ниномия|JP
Momoko Kobori|Момоко Кобори|JP
Ayano Shimizu|Аяно Симидзу|JP
Lyudmyla Kichenok|Людмила Киченок|UA
Nadiia Kichenok|Надежда Киченок|UA
Alexandra Panova|Александра Панова|RU
Irina Khromacheva|Ирина Хромачёва|RU
Vera Zvonareva|Вера Звонарева|RU
Mariia Kozyreva|Мария Козырева|RU
Maria Kozyreva|Мария Козырева|RU
Ekaterina Yashina|Екатерина Яшина|RU
Ekaterina Ovcharenko|Екатерина Овчаренко|RU
Elena Pridankina|Елена Приданкина|RU
Anastasia Tikhonova|Анастасия Тихонова|RU
Iryna Shymanovich|Ирина Шиманович|BY
Aldila Sutjiadi|Алдила Сутджиади|ID
Kristina Mladenovic|Кристина Младенович|FR
Ulrikke Eikeri|Ульрикке Эйкери|NO
Gabriela Dabrowski|Габриэла Дабровски|CA
Aleksandra Krunic|Александра Крунич|RS
Demi Schuurs|Деми Схюрс|NL
Isabelle Haverlag|Изабель Ховерлаг|NL
Ingrid Neel|Ингрид Нил|EE
Sara Errani|Сара Эррани|IT
Magali Kempen|Магали Кемпен|BE
Elise Mertens|Элизе Мертенс|BE
Katarzyna Piter|Катажина Питер|PL
Alicja Rosolska|Алисия Росольска|PL
Luisa Stefani|Луиза Стефани|BR
Ingrid Martins|Ингрид Гамарра Мартинс|BR
Laura Pigossi|Лаура Пигосси|BR
Jesika Maleckova|Джесика Малечкова|CZ
Miriam Skoch|Мириам Шкох|CZ
Anna Siskova|Анна Шишкова|CZ
Anastasia Detiuc|Анастасия Детюк|CZ
Barbora Krejcikova|Барбора Крейчикова|CZ
Katerina Siniakova|Катерина Синякова|CZ
Andreja Klepac|Андрея Клепач|SI
Darija Jurak Schreiber|Дарья Юрак Шрайбер|HR
Laura Siegemund|Лаура Зигемунд|DE
Eudice Chong|Юдис Чонг|HK
Peangtarn Plipuech|Пеангтарн Плипуеч|TH
Sara Sorribes Tormo|Сара Соррибес Тормо|ES
Cristina Bucsa|Кристина Букша|ES
Irina-Camelia Begu|Ирина-Камелия Бегу|RO
Alexa Guarachi|Алекса Гуарачи|CL
Nicole Fossa Huergo|Николь Фосса-Уэрго|AR
Julian Cash|Джулиан Кэш|GB
Lloyd Glasspool|Ллойд Гласспул|GB
Henry Patten|Генри Паттен|GB
Joe Salisbury|Джо Солсбери|GB
Neal Skupski|Нил Скупски|GB
Luke Johnson|Люк Джонсон|GB
Harri Heliovaara|Харри Хелиоваара|FI
Marcelo Arevalo|Марсело Аревало|SV
Mate Pavic|Мате Павич|HR
Nikola Mektic|Никола Мектич|HR
Ivan Dodig|Иван Додиг|HR
Marcel Granollers|Марсель Гранольерс|ES
Horacio Zeballos|Орасио Себальос|AR
Maximo Gonzalez|Максимо Гонсалес|AR
Andres Molteni|Андрес Мольтени|AR
Guido Andreozzi|Гвидо Андреоцци|AR
Simone Bolelli|Симоне Болелли|IT
Andrea Vavassori|Андреа Вавассори|IT
Kevin Krawietz|Кевин Кравиц|DE
Tim Puetz|Тим Пюц|DE
Christian Harrison|Кристиан Харрисон|US
Evan King|Эван Кинг|US
Austin Krajicek|Остин Крайчек|US
Rajeev Ram|Раджив Рам|US
Nathaniel Lammons|Натаниэль Ламмонс|US
Jackson Withrow|Джексон Уитроу|US
Hugo Nys|Юго Нис|MC
Edouard Roger-Vasselin|Эдуар Роже-Васслен|FR
Sadio Doumbia|Садио Думбия|FR
Fabien Reboul|Фабьен Ребуль|FR
Manuel Guinard|Мануэль Гинар|FR
Matthew Ebden|Мэттью Эбден|AU
John Peers|Джон Пирс|AU
Max Purcell|Макс Пёрселл|AU
Jordan Thompson|Джордан Томпсон|AU
Michael Venus|Майкл Винус|NZ
Rohan Bopanna|Рохан Бопанна|IN
Yuki Bhambri|Юки Бхамбри|IN
Joran Vliegen|Йоран Флиген|BE
Sander Gille|Сандер Жилле|BE
Wesley Koolhof|Уэсли Колхоф|NL
Robin Haase|Робин Хасе|NL
Sem Verbeek|Сэм Вербек|NL
Jan Zielinski|Ян Зелински|PL
Alexander Erler|Александр Эрлер|AT
Lucas Miedler|Лукас Мидлер|AT
Santiago Gonzalez|Сантьяго Гонсалес|MX
Rafael Matos|Рафаэль Матос|BR
Marcelo Melo|Марсело Мело|BR
"""

DOUBLES = tuple(tuple(line.split("|")) for line in _NAMES.strip().splitlines())
