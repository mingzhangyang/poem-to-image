import type { Language } from '../translations';
import type { CheckoutOutcome } from '../hooks/useCheckoutReturn';

interface CheckoutReturnCopy extends Record<CheckoutOutcome, { title: string; body: string }> {
  /** Label before the Stripe session ID. */
  reference: string;
}

/**
 * `pending` covers payments the app could not confirm yet. The hourly order
 * sweep settles them, hence "within two hours"; see docs/pricing.md.
 */
export const checkoutReturnCopy: Record<Language, CheckoutReturnCopy> = {
  en: {
    confirming: { title: 'Confirming your payment…', body: 'This usually takes a few seconds.' },
    fulfilled: { title: 'Payment received', body: 'Your Creator benefits and AI credits have been added to your account.' },
    pending: { title: 'Your payment is not confirmed yet', body: 'If you were charged, your purchase will be added automatically, usually within two hours. Please do not pay again. If it has not arrived by then, contact support with the reference below.' },
    review: { title: 'Your payment needs a manual check', body: 'Your purchase has not been added yet and we need to check it. Please do not pay again. Contact support with the reference below.' },
    canceled: { title: 'Checkout canceled', body: 'You have not been charged. You can choose a plan whenever you like.' },
    reference: 'Checkout reference',
  },
  'zh-CN': {
    confirming: { title: '正在确认付款…', body: '通常只需几秒钟。' },
    fulfilled: { title: '付款成功', body: 'Creator 权益和 AI 积分已添加到你的账户。' },
    pending: { title: '暂未确认到你的付款', body: '如果已经扣款，购买的权益会自动到账，通常不超过两小时，请勿重复付款。届时仍未到账，请提供下方的结账引用联系支持。' },
    review: { title: '这笔付款需要人工核对', body: '权益尚未到账，需要我们核对，请勿重复付款。请提供下方的结账引用联系支持。' },
    canceled: { title: '已取消结账', body: '没有产生扣款，你可以随时重新选择套餐。' },
    reference: '结账引用',
  },
  'zh-TW': {
    confirming: { title: '正在確認付款…', body: '通常只需幾秒鐘。' },
    fulfilled: { title: '付款成功', body: 'Creator 權益和 AI 點數已加入你的帳戶。' },
    pending: { title: '尚未確認到你的付款', body: '如果已經扣款，購買的權益會自動入帳，通常不超過兩小時，請勿重複付款。屆時仍未入帳，請提供下方的結帳參照聯絡支援。' },
    review: { title: '這筆付款需要人工核對', body: '權益尚未入帳，需要我們核對，請勿重複付款。請提供下方的結帳參照聯絡支援。' },
    canceled: { title: '已取消結帳', body: '沒有產生扣款，你可以隨時重新選擇方案。' },
    reference: '結帳參照',
  },
  ja: {
    confirming: { title: 'お支払いを確認しています…', body: '通常は数秒で完了します。' },
    fulfilled: { title: 'お支払いが完了しました', body: 'Creator の特典と AI クレジットをアカウントに追加しました。' },
    pending: { title: 'お支払いをまだ確認できていません', body: '請求が発生している場合、購入内容は通常2時間以内に自動で反映されます。重ねてお支払いにならないでください。それでも反映されない場合は、下記の決済参照番号を添えてサポートへご連絡ください。' },
    review: { title: 'お支払いの確認が必要です', body: '購入内容はまだ反映されておらず、担当者による確認が必要です。重ねてお支払いにならないでください。下記の決済参照番号を添えてサポートへご連絡ください。' },
    canceled: { title: 'お支払いをキャンセルしました', body: '請求は発生していません。プランはいつでも選び直せます。' },
    reference: '決済参照番号',
  },
  ko: {
    confirming: { title: '결제를 확인하는 중…', body: '보통 몇 초면 완료됩니다.' },
    fulfilled: { title: '결제가 완료되었습니다', body: 'Creator 혜택과 AI 크레딧이 계정에 추가되었습니다.' },
    pending: { title: '아직 결제를 확인하지 못했습니다', body: '이미 청구되었다면 구매 내역이 보통 2시간 이내에 자동으로 반영됩니다. 다시 결제하지 마세요. 그때까지 반영되지 않으면 아래 결제 참조 번호와 함께 지원팀에 문의하세요.' },
    review: { title: '결제 확인이 필요합니다', body: '구매 내역이 아직 반영되지 않았으며 담당자의 확인이 필요합니다. 다시 결제하지 마세요. 아래 결제 참조 번호와 함께 지원팀에 문의하세요.' },
    canceled: { title: '결제를 취소했습니다', body: '청구된 금액은 없습니다. 언제든지 요금제를 다시 선택할 수 있습니다.' },
    reference: '결제 참조 번호',
  },
  es: {
    confirming: { title: 'Confirmando tu pago…', body: 'Suele tardar unos segundos.' },
    fulfilled: { title: 'Pago recibido', body: 'Hemos añadido las ventajas de Creator y los créditos de IA a tu cuenta.' },
    pending: { title: 'Aún no hemos confirmado tu pago', body: 'Si se te ha cobrado, la compra se añadirá automáticamente, normalmente en menos de dos horas. No vuelvas a pagar. Si no aparece para entonces, contacta con soporte e indica la referencia de abajo.' },
    review: { title: 'Tu pago necesita una revisión manual', body: 'La compra aún no se ha añadido y debemos revisarla. No vuelvas a pagar. Contacta con soporte e indica la referencia de abajo.' },
    canceled: { title: 'Pago cancelado', body: 'No se te ha cobrado nada. Puedes elegir un plan cuando quieras.' },
    reference: 'Referencia del pago',
  },
  fr: {
    confirming: { title: 'Confirmation de votre paiement…', body: 'Cela prend généralement quelques secondes.' },
    fulfilled: { title: 'Paiement reçu', body: 'Vos avantages Creator et vos crédits IA ont été ajoutés à votre compte.' },
    pending: { title: 'Votre paiement n’est pas encore confirmé', body: 'Si vous avez été débité, votre achat sera ajouté automatiquement, généralement sous deux heures. Ne payez pas une seconde fois. S’il n’apparaît toujours pas, contactez l’assistance en indiquant la référence ci-dessous.' },
    review: { title: 'Votre paiement doit être vérifié', body: 'Votre achat n’a pas encore été ajouté et nous devons le vérifier. Ne payez pas une seconde fois. Contactez l’assistance en indiquant la référence ci-dessous.' },
    canceled: { title: 'Paiement annulé', body: 'Vous n’avez pas été débité. Vous pouvez choisir une formule quand vous le souhaitez.' },
    reference: 'Référence du paiement',
  },
  de: {
    confirming: { title: 'Zahlung wird bestätigt…', body: 'Das dauert normalerweise nur wenige Sekunden.' },
    fulfilled: { title: 'Zahlung erhalten', body: 'Ihre Creator-Vorteile und KI-Credits wurden Ihrem Konto hinzugefügt.' },
    pending: { title: 'Ihre Zahlung ist noch nicht bestätigt', body: 'Falls Sie belastet wurden, wird Ihr Kauf automatisch hinzugefügt, normalerweise innerhalb von zwei Stunden. Bitte zahlen Sie nicht erneut. Fehlt er danach noch, kontaktieren Sie den Support mit der Referenz unten.' },
    review: { title: 'Ihre Zahlung muss manuell geprüft werden', body: 'Ihr Kauf wurde noch nicht hinzugefügt und muss geprüft werden. Bitte zahlen Sie nicht erneut. Kontaktieren Sie den Support mit der Referenz unten.' },
    canceled: { title: 'Bezahlvorgang abgebrochen', body: 'Es wurde nichts abgebucht. Sie können jederzeit einen Plan auswählen.' },
    reference: 'Zahlungsreferenz',
  },
};
