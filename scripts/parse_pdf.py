#!/usr/bin/env python3
import subprocess
import re
import json
import sys

def parse_pdf(pdf_path='pytania-TS.pdf'):
    raw = subprocess.check_output(['pdftotext', '-layout', pdf_path, '-'], text=True)
    lines = [l.rstrip() for l in raw.replace('\x0c', '\n').splitlines()]

    image_map = {
        25: 'images/diagram-000.png',
        29: 'images/diagram-001.png',
        56: 'images/diagram-002.png',
        57: 'images/diagram-003.png',
        68: 'images/diagram-004.png',
        89: 'images/diagram-005.png',
        94: 'images/diagram-006.png',
        95: 'images/diagram-007.png',
        96: 'images/diagram-008.png',
        97: 'images/diagram-009.png',
    }

    questions = []
    cur_q = None
    cur_opt = None

    q_re = re.compile(r'^\s*(\d{1,3})\.\s+(.*)$')
    opt_re = re.compile(r'^\s+([a-f])\.\s+(.*)$')

    for line in lines:
        if not line.strip():
            continue
        m_q = q_re.match(line)
        expected_id = len(questions) + 1 + (1 if cur_q is not None else 0)
        if m_q and int(m_q.group(1)) == expected_id:
            if cur_q:
                questions.append(cur_q)
            qid = int(m_q.group(1))
            cur_q = {
                'id': qid,
                'text': m_q.group(2).strip(),
                'code': [],
                'image': image_map.get(qid),
                'options': []
            }
            cur_opt = None
            continue

        m_o = opt_re.match(line)
        if m_o and cur_q is not None:
            expected_letter = chr(ord('a') + len(cur_q['options']))
            if m_o.group(1) == expected_letter:
                cur_opt = {'key': m_o.group(1), 'text': m_o.group(2).strip()}
                cur_q['options'].append(cur_opt)
                continue

        if cur_q is not None:
            s = line.strip()
            if cur_opt is not None:
                cur_opt['text'] += ' ' + s
            else:
                if (
                    s.startswith(('Floor(', 'Router(', 'Switch(', 'R1(', 'R2(', 'SW1(', 'C:\\', 'ping ', 'tracert '))
                    or (cur_q['code'] and not s.endswith('?'))
                ):
                    cur_q['code'].append(s)
                else:
                    cur_q['text'] += ' ' + s

    if cur_q:
        questions.append(cur_q)

    # Clean whitespace and detect multi-select count
    for q in questions:
        q['text'] = re.sub(r'\s+', ' ', q['text']).strip()
        for o in q['options']:
            o['text'] = re.sub(r'\s+', ' ', o['text']).strip()
        # Detect multi-choice hints
        t_low = q['text'].lower()
        if 'wybierz trzy' in t_low or '(wybierz trzy' in t_low:
            q['selectCount'] = 3
        elif 'wybierz dwa' in t_low or 'wybierz dwie' in t_low or '(wybierz dwa' in t_low or '(wybierz dwie' in t_low:
            q['selectCount'] = 2
        else:
            q['selectCount'] = 1

    return questions

if __name__ == '__main__':
    qs = parse_pdf()
    print(f'Parsed {len(qs)} questions')
    bad = [q['id'] for q in qs if len(q['options']) < 3]
    print('Questions with <3 options:', bad)
    for q in qs:
        if len(q['options']) != 4 or q['code'] or q['image'] or q['selectCount'] > 1:
            print(f"Q{q['id']:03d}: opts={len(q['options'])}, sel={q['selectCount']}, code={len(q['code'])}, img={q['image']}")
    with open('/tmp/parsed_questions.json', 'w', encoding='utf-8') as f:
        json.dump(qs, f, ensure_ascii=False, indent=2)
