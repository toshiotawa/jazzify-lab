-- Keep legacy intents readable and allow the single-price coaching checkout.
-- Replace the constraint atomically so no writes can bypass validation.
alter table public.checkout_intents
  drop constraint checkout_intents_product_kind_check,
  add constraint checkout_intents_product_kind_check
    check (product_kind in ('premium', 'coaching', 'bundle', 'coaching_plan'));
