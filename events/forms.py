from django import forms

from .models import Registration


class RegistrationForm(forms.ModelForm):
    sectors = forms.MultipleChoiceField(label='حوزه کاری', required=False, widget=forms.CheckboxSelectMultiple)
    interests = forms.MultipleChoiceField(label='علاقه‌مندی', required=False, widget=forms.CheckboxSelectMultiple)

    class Meta:
        model = Registration
        fields = ['full_name', 'organization', 'position', 'email', 'sectors', 'interests']

    def __init__(self, *args, event, **kwargs):
        super().__init__(*args, **kwargs)
        for key in ('sectors', 'interests'):
            self.fields[key].choices = [(s.strip(), s.strip()) for s in getattr(event, key).splitlines() if s.strip()]
