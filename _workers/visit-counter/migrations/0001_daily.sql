-- 날짜(한국 시간) 하나에 숫자 하나. 사람을 가리키는 값은 어디에도 없다.
CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY,
  n   INTEGER NOT NULL DEFAULT 0
);
