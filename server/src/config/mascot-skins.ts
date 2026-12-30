
export type MascotVariant = 'planner' | 'economic' | 'nutrition';
export type MascotSkin = { id: string; variant: MascotVariant; name: string; description: string; rank: 0 | 2 | 3; achievementLevel?:number; comingSoon?:boolean };
export const MASCOT_SKINS: readonly MascotSkin[] = [
  { id:'classic', variant:'planner', name:'Верный помощник', description:'Фирменный Планик без аксессуаров.', rank:0 },
  { id:'cat', variant:'planner', name:'Котик концентрации', description:'Кошачьи ушки в цвет корпуса. При размышлении двигаются независимо друг от друга.', rank:0, achievementLevel:5 },
  { id:'northern', variant:'planner', name:'Полярник фокуса', description:'Объёмный вязаный шарф, шапка и варежки. При наведении греет руки.', rank:2 },
  { id:'maestro', variant:'planner', name:'Маэстро привычек', description:'Бордовый берет и шейный платок с золотой булавкой.', rank:0, achievementLevel:6 },
  { id:'zoomer', variant:'planner', name:'Зумер рабочего потока', description:'Короткая светлая причёска, мятная рубашка и смартфон. Листает телефон и убирает его при наведении.', rank:2 },
  { id:'pirate', variant:'planner', name:'Расхититель задач', description:'Красная бандана, жилет и повязка. Изучает карту сокровищ, а при наведении приподнимает повязку.', rank:2 },
  { id:'wizard', variant:'planner', name:'Астролог приоритетов', description:'Звёздная шляпа и прилегающая накидка. Магический шар и расклад карт.', rank:3 },
  { id:'ninja', variant:'planner', name:'Ниндзя дедлайнов', description:'Тёмная повязка, сложенные руки и прищуренный взгляд. Исчезает в дыму при наведении и возвращается.', rank:3 },
  { id:'space', variant:'planner', name:'Космонавт продуктивности', description:'Прозрачный шлем и скафандр. В невесомости делает оборот, а при размышлении принимает сигнал спутника.', rank:3 },
  { id:'gandalf', variant:'planner', name:'Гэндальф планов', description:'Серая мантия, остроконечная шляпа и серебристая борода. При наведении достаёт посох и зажигает бело-голубой магический свет.', rank:0, achievementLevel:8 },
  { id:'potter', variant:'planner', name:'Планик Поттер', description:'Круглые очки, бордово-золотой шарф и молния. При наведении достаёт палочку, светящуюся бирюзовым светом.', rank:0, achievementLevel:9 },
  { id:'jedi', variant:'planner', name:'Джедай планирования', description:'Коричневый капюшон и светлая туника. При наведении прищуривается, достаёт и зажигает световой меч.', rank:0, achievementLevel:10 },
  { id:'classic', variant:'economic', name:'Верный казначей', description:'Фирменный Экономыч без аксессуаров.', rank:0 },
  { id:'cat', variant:'economic', name:'Котик накоплений', description:'Золотистые кошачьи ушки. При размышлении двигаются независимо друг от друга.', rank:0, achievementLevel:5 },
  { id:'king', variant:'economic', name:'Король', description:'Рубиновый скипетр, золотая корона, драгоценности и бархатный трон. Приветствует короной и опирается на скипетр при размышлении.', rank:3 },
  { id:'banker', variant:'economic', name:'Хранитель бюджета', description:'Белая рубашка, красный галстук и очки. Пересчитывает деньги и складывает их в портфель.', rank:2 },
  { id:'doctor-finance', variant:'economic', name:'Доктор финансов', description:'Алый плащ, синий костюм и золотой амулет. При наведении поднимает руки, заставляя зелёный камень левитировать.', rank:0, achievementLevel:10 },
  { id:'classic', variant:'nutrition', name:'Верный помощник', description:'Фирменный Рационыч без аксессуаров.', rank:0 },
  { id:'nutrition-chef', variant:'nutrition', name:'Шеф всея кухни', description:'Белый китель, красная отделка и поварской колпак. При наведении поправляет колпак.', rank:0, comingSoon:true },
  { id:'nutrition-bob', variant:'nutrition', name:'Мастер крабсбургера', description:'Жёлтый корпус, морская шапочка и красный галстук. Жарит котлетки на гриле.', rank:0, comingSoon:true },
  { id:'nutrition-sanji', variant:'nutrition', name:'Чёрная нога', description:'Золотистая чёлка, чёрный костюм и сковорода. Подбрасывает овощи в языках огня.', rank:2 },
  { id:'nutrition-panda', variant:'nutrition', name:'Воин пельмешек', description:'Чёрно-белый костюм, соломенная шляпа и миска пельмешек. Щёлкает палочками.', rank:3 },
];
export function findMascotSkin(variant: unknown, id: unknown): MascotSkin | undefined {
  return MASCOT_SKINS.find(skin => skin.variant === variant && skin.id === id);
}
export function mascotSkinUnlocked(skin:MascotSkin,rank:number,completed:ReadonlySet<number>=new Set()):boolean {
  return !skin.comingSoon&&(skin.achievementLevel!==undefined?completed.has(skin.achievementLevel):rank>=skin.rank);
}
export function effectiveMascotSkin(variant: MascotVariant, id: unknown, rank: number,completed:ReadonlySet<number>=new Set()): string {
  const skin = findMascotSkin(variant, id);
  return skin && mascotSkinUnlocked(skin,rank,completed) ? skin.id : 'classic';
}
