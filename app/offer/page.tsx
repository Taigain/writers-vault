export const metadata = { title: "Writer's Vault — публичная оферта" }

const SECTIONS: { h: string; p: string[] }[] = [
  {
    h: '1. Предмет оферты',
    p: [
      'Продавец предоставляет покупателю простую (неисключительную) лицензию на использование программы для ЭВМ «Writer\'s Vault» в редакции Pro — пожизненно, без ограничения срока действия.',
      'Стоимость лицензии — 1890 ₽ (одна тысяча восемьсот девяносто рублей). Во время активного триала действует промо-цена 1490 ₽.',
    ],
  },
  {
    h: '2. Акцепт оферты',
    p: [
      'Акцептом настоящей оферты является факт оплаты лицензии. С момента успешной оплаты договор считается заключённым.',
      'Оплата проходит через платёжный сервис ЮKassa. Чек по 54-ФЗ формируется автоматически и направляется на адрес электронной почты, указанный покупателем при оплате.',
    ],
  },
  {
    h: '3. Состав лицензии Pro',
    p: [
      'Премиум-срезы: облачный резерв через папки ваших облачных клиентов, группы словаря, связи серий, иллюстрации в тексте главы, генеалогическое древо персонажей, цели письма с тепловой картой, шаблоны сюжета, настраиваемые поля персонажей, карта мира.',
      'Все остальные возможности приложения доступны бесплатно и бессрочно.',
    ],
  },
  {
    h: '4. Привязка и устройства',
    p: [
      'Лицензия привязана к личному кабинету и поддерживает до трёх устройств с возможностью отвязки из кабинета.',
      'Ключ активации доступен в личном кабинете сразу после оплаты.',
    ],
  },
  {
    h: '5. Скидки и промокоды',
    p: [
      'Скидка предоставляется промокодом, который вводится при оплате. Размер скидки — от нескольких процентов до 100% стоимости лицензии; при скидке 100% лицензия активируется без платежа, чек не формируется.',
      'Промокод действует однократно на устройство и может быть ограничен сроком действия и общим числом использований.',
      'При возврате уплаченной суммы использование промокода не восстанавливается: код остаётся израсходованным.',
    ],
  },
  {
    h: '6. Возврат средств',
    p: [
      'Возврат возможен в течение 14 дней с момента оплаты без объяснения причин.',
      'При возврате уплаченная сумма возвращается полностью, в том числе если оплата была произведена со скидкой по промокоду: возвращается фактически уплаченная сумма.',
      'Для возврата направьте запрос на support@writersvault.ru с указанием почты, использованной при оплате. Возврат производится тем же способом оплаты, которым была произведена покупка.',
    ],
  },
  {
    h: '7. Данные и приватность',
    p: [
      'Книги, персонажи, заметки и тексты хранятся локально на устройстве автора. Сервер лицензий хранит только статус лицензии, список устройств и обезличенную статистику при включённом тумблере.',
    ],
  },
  {
    h: '8. Реквизиты',
    p: ['Продавец: реквизиты указаны в чеке и в личном кабинете.', 'Поддержка: support@writersvault.ru'],
  },
]

const SECTIONS_EN: { h: string; p: string[] }[] = [
  {
    h: '1. Subject',
    p: [
      'The seller grants the buyer a non-exclusive lifetime license for the "Writer\'s Vault" Pro edition.',
      'Price — 1890 RUB; during an active trial the promo price is 1490 RUB.',
    ],
  },
  { h: '2. Acceptance', p: ['Acceptance is the fact of payment. A 54-FZ receipt is sent to the email provided at checkout via YooKassa.'] },
  { h: '3. Pro licence scope', p: ['Cloud backup through client folders, dictionary groups, series relations, inline illustrations, family tree, writing goals, plot templates, custom fields, world map. Everything else is free.'] },
  { h: '4. Devices', p: ['The licence is bound to the personal cabinet and supports up to three devices.'] },
  {
    h: '5. Discounts and promo codes',
    p: ['A discount is granted by a promo code entered at checkout. The discount ranges from a few percent up to 100%; at a 100% discount the licence activates without payment and no receipt is issued. A promo code works once per device and may be limited by expiry date and total usage. When a paid amount is refunded, the promo code usage is not restored: the code stays consumed.'],
  },
  {
    h: '6. Refunds',
    p: ['Refunds are available within 14 days without explanation — email support@writersvault.ru; the refund is issued by the original payment method. The amount actually paid is refunded in full, including purchases made with a promo discount.'],
  },
  { h: '7. Data', p: ['Books and texts stay local; the licence server stores only the licence status, devices and anonymized statistics.'] },
  { h: '8. Details', p: ['Seller details are in the receipt and the cabinet. Support: support@writersvault.ru'] },
]

export default function OfferPage() {
  return (
    <div className="page-wrap mx-auto px-8 py-10 max-w-3xl">
      <h1 className="text-2xl font-bold mb-2">Публичная оферта и политика возвратов</h1>
      <p className="text-sm mb-8" style={{ color: 'var(--soft)' }}>
        Writer&apos;s Vault Pro · лицензия на программу, 1890 ₽, возврат 14 дней
      </p>
      <div className="card p-6 space-y-6" data-offer="1">
        {SECTIONS.map((s) => (
          <section key={s.h}>
            <h2 className="font-semibold mb-2">{s.h}</h2>
            {s.p.map((line, i) => (
              <p key={i} className="text-sm mb-2" style={{ lineHeight: 1.6 }}>
                {line}
              </p>
            ))}
          </section>
        ))}
        <details>
          <summary className="cursor-pointer text-sm font-semibold">English version</summary>
          <div className="mt-3 space-y-4">
            {SECTIONS_EN.map((s) => (
              <section key={s.h}>
                <h3 className="font-semibold mb-1 text-sm">{s.h}</h3>
                {s.p.map((line, i) => (
                  <p key={i} className="text-sm mb-2" style={{ lineHeight: 1.6 }}>
                    {line}
                  </p>
                ))}
              </section>
            ))}
          </div>
        </details>
      </div>
    </div>
  )
}
