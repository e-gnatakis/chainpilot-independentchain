-- Correct Base58 encoding when the byte sequence has leading zeroes.
-- The old implementation trimmed trailing "1" characters from the encoded
-- numeric portion, which can remove valid Base58 digits.

create or replace function ic.base58_encode(p_data bytea)
returns text
language plpgsql
immutable
strict
set search_path to 'pg_catalog', 'pg_temp'
as $$
declare
  alphabet constant text := '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  work bytea := p_data;
  zeroes integer := 0;
  i integer;
  carry integer;
  value integer;
  digit integer;
  nonzero boolean;
  result text := '';
begin
  if octet_length(work) = 0 then
    return '';
  end if;

  while zeroes < octet_length(work) and get_byte(work, zeroes) = 0 loop
    zeroes := zeroes + 1;
  end loop;

  -- An all-zero byte string is represented only by its leading-zero prefix.
  if zeroes = octet_length(work) then
    return repeat('1', zeroes);
  end if;

  loop
    carry := 0;
    nonzero := false;
    for i in 0..octet_length(work) - 1 loop
      value := carry * 256 + get_byte(work, i);
      digit := value / 58;
      carry := value % 58;
      work := set_byte(work, i, digit);
      if digit <> 0 then
        nonzero := true;
      end if;
    end loop;
    result := substr(alphabet, carry + 1, 1) || result;
    exit when not nonzero;
  end loop;

  -- Preserve every digit from the numeric conversion. A trailing "1" may
  -- be significant and must never be trimmed to account for leading zeroes.
  return repeat('1', zeroes) || result;
end;
$$;

do $$
begin
  if ic.base58_encode(decode('003a', 'hex')) <> '121' then
    raise exception 'Base58 leading-zero/trailing-one regression';
  end if;
  if ic.base58_encode(decode('3a', 'hex')) <> '21' then
    raise exception 'Base58 numeric conversion regression';
  end if;
  if ic.base58_encode(decode(repeat('00', 32), 'hex')) <> repeat('1', 32) then
    raise exception 'Base58 all-zero public-key regression';
  end if;
  if ic.base58_encode(decode('0001', 'hex')) <> '12' then
    raise exception 'Base58 single nonzero byte regression';
  end if;
  if ic.base58_encode(decode('069b8857feab8184fb687f634618c035dac439dc1aeb3b5598a0f00000000001', 'hex'))
     <> 'So11111111111111111111111111111111111111112' then
    raise exception 'Base58 wrapped SOL mint regression';
  end if;
  if ic.base58_encode(decode('c6fa7af3bedbad3a3d65f36aabc97431b1bbe4c2d2f6e0e47ca60203452f5d61', 'hex'))
     <> 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' then
    raise exception 'Base58 USDC mint regression';
  end if;
  if ic.base58_encode(decode('06ddf6e1d765a193d9cbe146ceeb79ac1cb485ed5f5b37913a8cf5857eff00a9', 'hex'))
     <> 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' then
    raise exception 'Base58 SPL Token program regression';
  end if;
end;
$$;

revoke all on function ic.base58_encode(bytea) from public, anon, authenticated;
grant execute on function ic.base58_encode(bytea) to postgres;
