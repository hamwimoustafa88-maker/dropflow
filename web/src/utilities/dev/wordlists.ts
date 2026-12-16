// SPDX-License-Identifier: GPL-3.0-or-later
// Word lists written for DropFlow's passphrase generator: common, easy-to-type words, no names, no offensive words.
// Duplicates are removed when the module loads, so the sizes shown on the page (and used for the entropy) are exact.

const unique = (s: string) => [...new Set(s.trim().split(/\s+/))];

export const ENGLISH_WORDS: readonly string[] = unique(`
able acid acorn actor adapt adult agent agree ahead aim air alarm album alert alley allow almond alpha amber amount
anchor angle ankle answer apple april apron arch arena arm armor army arrow art ash aside atlas atom attic august
aunt autumn avenue award awake axis baby back bacon badge bag bake balance ball bamboo banana band bank barn barrel
basil basket bath beach bead beam bean bear beard beat bed bee beef bell belt bench berry bike bird birth biscuit
blade blank blanket blend bloom blue board boat body bold bolt bone bonus book boot border bottle bowl box brain
branch brass bread breeze brick bridge brief bright brook broom brown brush bubble bucket bud buffalo build bulb
bundle burst bus butter button cabin cable cactus cake calm camel camera camp canal candle candy canoe canvas canyon
cape car card cargo carpet carrot cart castle cat cave cedar cell cement chain chair chalk channel chapter charm
chart cheese cherry chess chest chicken chief chimney chip circle city clay clean clerk cliff climb clock cloth cloud
clover club coach coast coat cobalt cocoa coconut code coffee coin cold comet comic compass cook copper coral cord
corn corner cotton couch country cousin cover crab craft crane crayon cream creek crew cricket crisp crown crystal
cube cup curtain curve cushion cycle daisy dance dawn deck deer delta denim desert desk dial diamond diary dinner
dish dock doctor dog dolphin domain donkey door dove dragon drama drawer dream dress drift drink drum duck dune dust
eagle early earth easel east echo edge eel egg elbow elder elm ember empty energy engine equal eraser essay evening
exact exit fabric face fact falcon family fan farm feather fence fern ferry festival fiber field fig film final
finger fire fish flag flame flask fleet flint flock floor flour flower flute foam focus fog folder forest fork fossil
fountain fox frame fresh frog frost fruit fuel garden garlic gate gear gem giant ginger glacier glass globe glove
glow goat gold golf goose grain grape graph grass gravel green grid grill group guard guest guide guitar gulf habit
hammer hand harbor harp hat hawk hazel head heart hedge helmet herb hero hill hinge hobby honey hood hook hope horizon
horn horse hotel hour house humor hut ice icon idea igloo inch index ink input insect iron island ivory jacket jade
jar jazz jelly jewel job jungle juice jump kayak kettle key kid kidney kind king kite kitten knee knife knot label
ladder lady lagoon lake lamp lane laptop large laser latch lava lawn layer leaf lemon lens letter level lever library
light lily lime linen lion liquid list lizard llama loaf lobster lock locust lodge log loop lotus lunar lunch magnet
mango maple marble market mask meadow medal melon memory mesh metal meteor milk mill mineral mint mirror mist mitten
model moment monkey month moon moss motor mountain mouse mouth mud mug museum music mustard nail napkin nation navy
neck needle nest net network night noble noodle north nose note novel number nut oak oasis ocean octave olive onion
opal open orange orbit orchard organ otter oven owl oxygen paddle page paint palace palm panda paper parade parcel
park parrot pasta path peach peak peanut pear pearl pebble pencil pepper piano picnic pier pigeon pillow pilot pine
pipe pizza planet plant plate plaza plum pocket poem polar pond pony pool poppy port potato pottery powder prism
puzzle pyramid quartz queen quest quiet quilt rabbit radar radio rail rain rainbow raven razor reef relay ribbon rice
ridge ring river road robin robot rocket roof room root rope rose ruby rug ruler sable saddle safari sail salad salmon
salt sand satin sauce scale scarf school scout screen sea seal season seed shadow shark sheep shelf shell shield ship
shirt shoe shore signal silk silver singer siren sister sketch ski sky slate sled slope smile snail snake snow soap
sock sofa soil solar song soup south space spark spice spider spike spiral sponge spoon spring sprout square squid
stable stage stair star statue steam steel stem step stone stool storm story stove straw stream street string studio
sugar suit summer sun sunset swamp swan sweater swing sword table tablet tail talent tango tank tea teacher temple
tennis tent thread throne thumb ticket tide tiger timber toast token tomato tool topaz torch tower town toy track
tractor trail train tree trend triangle trophy truck trumpet tulip tuna tunnel turkey turtle tutor twig umbrella uncle
unit urban valley vapor vase velvet vessel video village vine violet violin visa voice volcano voyage wagon wallet
walnut walrus wand water wave wax weather web whale wheat wheel whistle willow window wing winter wire wizard wolf
wood wool word world yacht yard yarn year yellow yogurt young zebra zero zinc zone
`);

export const ARABIC_WORDS: readonly string[] = unique(`
باب بيت شمس قمر نجم بحر نهر جبل وادي سهل غيمة مطر ثلج ريح نسيم شجرة زهرة وردة ورقة غصن جذر بذرة ثمرة تفاحة
برتقالة ليمونة رمانة عنب تين زيتون نخلة تمر موز خبز ملح سكر عسل حليب جبن زبدة شاي قهوة ماء كوب صحن ملعقة شوكة
سكين قدر فرن باقة سلة حقيبة كتاب دفتر قلم ممحاة مسطرة لوح طاولة كرسي سرير وسادة بطانية نافذة جدار سقف درج مفتاح
قفل ساعة مرآة مصباح شمعة سجادة ستارة حديقة سور بوابة شارع طريق جسر نفق ميناء سفينة قارب مجداف شراع مرساة جزيرة
شاطئ رمل صدفة موجة لؤلؤة مرجان سمكة حوت دلفين سلحفاة نورس صقر نسر حمامة عصفور بلبل ببغاء بومة غراب طاووس جمل
حصان غزال أرنب سنجاب ثعلب ذئب أسد نمر فهد دب فيل زرافة قرد حمار بقرة خروف ماعز قطة كلب فأر نحلة فراشة نملة
عنكبوت حلزون ضفدع تمساح قطار حافلة سيارة دراجة طائرة صاروخ مركبة عجلة محرك وقود خريطة بوصلة رحلة سفر فندق مطار
محطة سوق متجر مخبز مكتبة مدرسة جامعة مسرح متحف ملعب حديد نحاس ذهب فضة ياقوت زمرد ماس رخام حجر طين خشب زجاج ورق
قماش حرير صوف قطن خيط إبرة زر قميص سروال معطف قبعة حذاء جورب وشاح قفاز خاتم سوار قلادة مظلة عصا فانوس جرس طبل
عود ناي كمان بيانو لحن أغنية قصيدة قصة رواية حكاية لوحة صورة رسم لون أحمر أزرق أخضر أصفر أبيض أسود بني رمادي
بنفسجي برتقالي فجر صباح ظهر عصر مساء ليل أمس غدا شتاء ربيع صيف خريف يناير شهر سنة يوم ساعة دقيقة لحظة رقم
حساب درس سؤال جواب فكرة حلم أمل فرح ضحكة بسمة صديق جار ضيف طبيب معلم مهندس فلاح خباز نجار حداد بحار طيار رسام
كاتب شاعر مغني لاعب عداء سباح بطل كنز لغز مفتاح خيمة واحة صحراء كثبان غابة مرج حقل بستان كرمة سنبلة قمح شعير
أرز عدس فول حمص جزر بصل ثوم طماطم خيار فلفل بطاطا ملفوف خس نعناع زعتر قرفة هيل كمون زنجبيل فستق لوز جوز بندق
كستناء مشمش خوخ كرز توت بطيخ شمام جوافة مانجو أناناس كيوي نارنج يقطين ذرة سلم مطرقة منشار مسمار برغي حبل سلسلة
دلو مكنسة صابون منشفة مشط فرشاة معجون عطر بخور قنديل نجمة كوكب مجرة مذنب نيزك قوس قزح برق رعد ضباب ندى صقيع
بركان زلزال كهف صخرة تل هضبة سفح قمة ينبوع شلال بحيرة بركة جدول ساقية سد قناة منارة قلعة برج قصر كوخ مخيم
`);
