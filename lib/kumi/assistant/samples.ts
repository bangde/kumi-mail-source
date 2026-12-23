import type { AssistantThread } from './provider';

// Made-up emails for testing and comparing providers, so nobody has to paste a real one.

export interface Sample {
  id: string;
  label: string;
  thread: AssistantThread;
}

export const SAMPLES: readonly Sample[] = [
  {
    id: 'supplier',
    label: 'Late delivery (English)',
    thread: {
      subject: 'Order 4471: delivery and invoice',
      messages: [
        {
          from: 'Mia Tan <mia@harbour-supplies.example>', to: 'you@example.com', date: '2027-01-11T02:15:00Z',
          text: 'Hi,\n\nThe 120 chairs for order 4471 left our warehouse late. They will reach you on 21 January instead of 14 January. We are sorry about this and can take 5% off the invoice of USD 9,600.\n\nIs the new date all right for you?\n\nMia',
        },
        {
          from: 'you@example.com', to: 'Mia Tan <mia@harbour-supplies.example>', date: '2027-01-11T04:40:00Z',
          text: 'Hi Mia,\n\nOur opening is on 20 January, so the 21st is too late for all of them. Could you send at least 60 chairs before the 18th?\n\nThanks',
        },
        {
          from: 'Mia Tan <mia@harbour-supplies.example>', to: 'you@example.com', date: '2027-01-12T01:05:00Z',
          text: 'Hi,\n\nYes, 60 chairs can arrive on 17 January by express. That costs USD 380 extra, and we would share it half and half. The other 60 come on the 21st.\n\nCan we have a call on Wednesday 13 January at 3 pm Bangkok time to settle it? I need your answer by then to book the truck.\n\nMia',
        },
      ],
    },
  },
  {
    id: 'thai',
    label: 'Asking for a quote (Thai)',
    thread: {
      subject: 'ขอใบเสนอราคาเว็บไซต์ร้านอาหาร',
      messages: [
        {
          from: 'สมชาย ใจดี <somchai@baan-aroi.example>', to: 'you@example.com', date: '2027-01-11T03:30:00Z',
          text: 'สวัสดีครับ\n\nร้านของเรามี 3 สาขาในกรุงเทพฯ อยากทำเว็บไซต์ใหม่ให้ลูกค้าจองโต๊ะและดูเมนูได้ ทั้งภาษาไทยและอังกฤษ งบประมาณไม่เกิน 80,000 บาท และอยากเปิดใช้ก่อนวันที่ 1 มีนาคม\n\nรบกวนส่งใบเสนอราคาภายในวันศุกร์นี้ และถ้าสะดวก ขอนัดคุยวันพฤหัสบดีที่ 14 มกราคม เวลา 10.00 น. ที่สาขาสีลมครับ\n\nขอบคุณครับ\nสมชาย',
        },
      ],
    },
  },
];
